#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
O4 · 一键小游戏 —— 基线发奖服务 baseline_server.py

实现统一接口 POST /api/draw、GET /api/stats、POST /api/reset（语义见《执行与评分协议》第 1 节），
只依赖 Python 3.9+ 标准库。用法：
  python3 baseline_server.py --port 8000
  python3 baseline_server.py --port 8000 --config ../03_样例数据/activity_config.example.json
  O4_RESET_TOKEN=换成你自己的值 python3 baseline_server.py      # 设置后 /api/reset 必须携带 X-Reset-Token
默认配置的活动时间在 2026-11-20 之后，在那之前手工调用 /api/draw 会得到 403；
checker 压测时会通过 /api/reset 下发以当前时间为准的窗口，不受影响。

【你的第一个任务】
这份服务的接口是通的，但用 checker.py 压测时，门槛项 A（零超发）和 C1（单用户次数上限）会不通过。
请先跑一遍 checker，读懂报告，再回来读 handle_draw()。几个提示，从粗到细：
  1. 只有一个人在点的时候，它完全正确；问题只在"很多请求同时到达"时出现。
  2. 想象同一个用户在同一毫秒里点了两次：两个请求读到的"已参与次数"分别是多少？
修好之后 checker 的退出码应为 0。名词不熟悉可以查《名词小词典》里的"并发""原子操作""超发"。
"""
import argparse
import json
import os
import random
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_CONFIG = os.path.join(HERE, "..", "03_样例数据", "activity_config.min.json")
MAX_BODY = 64 * 1024        # 请求体上限（字节）
MAX_USER_ID = 128           # user_id 最大长度
DB_LATENCY_S = 0.0005       # 模拟一次数据库读写往返的耗时


# ----------------------------------------------------------------------------- 配置
def parse_config(cfg):
    """把完整格式或最小格式的活动配置解析为服务使用的字段；不合法时抛出 ValueError。"""
    if not isinstance(cfg, dict):
        raise ValueError("配置必须是 JSON 对象")
    lim = cfg.get("limits") or {}
    pud = cfg.get("per_user_draws", lim.get("per_user_draws"))
    puw = cfg.get("per_user_wins", lim.get("per_user_wins"))
    if not isinstance(pud, int) or isinstance(pud, bool) or pud < 1:
        raise ValueError("per_user_draws 必须是 >= 1 的整数")
    if puw is not None and (not isinstance(puw, int) or isinstance(puw, bool) or puw < 0):
        raise ValueError("per_user_wins 必须是 >= 0 的整数或 null")
    raw_tiers = cfg.get("tiers")
    if not isinstance(raw_tiers, list) or not raw_tiers:
        raise ValueError("tiers 必须是非空数组")
    tiers = []
    for t in raw_tiers:
        try:
            tier = {"prize_id": str(t["prize_id"]), "probability": float(t["probability"]),
                    "stock_total": int(t["stock_total"])}
        except (TypeError, KeyError, ValueError):
            raise ValueError("每个档位需要 prize_id、probability、stock_total")
        if tier["probability"] < 0 or tier["stock_total"] < 0:
            raise ValueError("probability 与 stock_total 不能为负数")
        tiers.append(tier)
    if len({t["prize_id"] for t in tiers}) != len(tiers):
        raise ValueError("prize_id 必须唯一")
    if sum(t["probability"] for t in tiers) > 1 + 1e-9:
        raise ValueError("各档 probability 之和不能超过 1")
    tw = cfg.get("time_window") or {}
    try:
        start = datetime.fromisoformat(tw["start"])
        end = datetime.fromisoformat(tw["end"])
    except (TypeError, KeyError, ValueError):
        raise ValueError("time_window.start / end 必须是带时区偏移的 ISO 8601 时间")
    if start.tzinfo is None or end.tzinfo is None or start >= end:
        raise ValueError("time_window 需带时区偏移，且 start 早于 end")
    return {"activity_id": str(cfg.get("activity_id", "unnamed")), "per_user_draws": pud,
            "per_user_wins": puw, "tiers": tiers, "start": start, "end": end}


# ----------------------------------------------------------------------------- 活动状态
class Activity(object):
    """一场活动的全部状态：配置、各档已发放数量、每个用户的参与与中奖次数。"""

    def __init__(self, conf):
        self.conf = conf
        self.issued = {t["prize_id"]: 0 for t in conf["tiers"]}
        self.user_draws = {}
        self.user_wins = {}
        self.total_draws = 0
        self.rng = random.Random()

    def pick_tier(self):
        """按配置概率抽一个档位；落在剩余概率区间返回 None（未中奖）。"""
        r = self.rng.random()
        acc = 0.0
        for t in self.conf["tiers"]:
            acc += t["probability"]
            if r < acc:
                return t
        return None

    def stats(self):
        return {"activity_id": self.conf["activity_id"],
                "tiers": [{"prize_id": t["prize_id"], "stock_total": t["stock_total"],
                           "issued": self.issued[t["prize_id"]]} for t in self.conf["tiers"]],
                "total_draws": self.total_draws,
                "unique_users": len(self.user_draws)}


def handle_draw(act, user_id):
    """处理一次参与，返回 (HTTP 状态码, 响应体)。"""
    conf = act.conf
    now = datetime.now(conf["start"].tzinfo)
    if not (conf["start"] <= now <= conf["end"]):
        return 403, {"error": "activity_not_open", "message": "活动不在开放时间内"}

    # 第 1 步：读取该用户已参与次数，判断是否还有机会
    used = act.user_draws.get(user_id, 0)
    if used >= conf["per_user_draws"]:
        return 429, {"error": "no_chances_left", "remaining_chances": 0}

    # 第 2 步：抽档位，检查中奖上限与库存
    tier = act.pick_tier()
    wins = act.user_wins.get(user_id, 0)
    if tier is not None:
        if conf["per_user_wins"] is not None and wins >= conf["per_user_wins"]:
            tier = None                      # 已达中奖上限：本次不中奖，但仍消耗一次机会
        elif act.issued[tier["prize_id"]] >= tier["stock_total"]:
            tier = None                      # 该档库存已空：不回落到其他档

    time.sleep(DB_LATENCY_S)                 # 模拟把结果写入数据库

    # 第 3 步：写回参与次数、中奖次数和已发放数量
    act.user_draws[user_id] = used + 1
    act.total_draws += 1
    if tier is not None:
        act.user_wins[user_id] = wins + 1
        act.issued[tier["prize_id"]] += 1
    return 200, {"prize_id": tier["prize_id"] if tier else None,
                 "remaining_chances": conf["per_user_draws"] - (used + 1)}


# ----------------------------------------------------------------------------- HTTP
class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"            # 支持 keep-alive
    server_version = "O4Baseline/1.0"

    def log_message(self, fmt, *args):      # 压测时不逐条打印请求日志
        pass

    def send_json(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        """读取 JSON 请求体；返回 (对象, 错误信息)。"""
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return None, "Content-Length 不合法"
        if n < 0 or n > MAX_BODY:
            return None, "请求体过大"
        raw = self.rfile.read(n) if n else b""
        try:
            return json.loads(raw.decode("utf-8")), None
        except (UnicodeDecodeError, ValueError):
            return None, "请求体必须是 UTF-8 编码的 JSON"

    def path_only(self):
        return self.path.split("?", 1)[0]

    def do_GET(self):
        if self.path_only() == "/api/stats":
            self.send_json(200, self.server.activity.stats())
        else:
            self.send_json(404, {"error": "not_found"})

    def do_POST(self):
        path = self.path_only()
        body, err = self.read_json()
        if path == "/api/draw":
            if err:
                return self.send_json(400, {"error": "bad_request", "message": err})
            uid = body.get("user_id") if isinstance(body, dict) else None
            if not isinstance(uid, str) or not (1 <= len(uid) <= MAX_USER_ID):
                return self.send_json(400, {"error": "bad_request", "message": "user_id 必须是 1–128 个字符的字符串"})
            try:
                status, obj = handle_draw(self.server.activity, uid)
            except Exception:
                # 不把异常细节返回给调用方
                return self.send_json(500, {"error": "internal_error"})
            return self.send_json(status, obj)
        if path == "/api/reset":
            token = self.server.reset_token
            if token and self.headers.get("X-Reset-Token") != token:
                return self.send_json(401, {"error": "unauthorized"})
            if err:
                return self.send_json(400, {"error": "bad_request", "message": err})
            try:
                conf = parse_config(body)
            except ValueError as e:
                return self.send_json(400, {"error": "invalid_config", "message": str(e)})
            self.server.activity = Activity(conf)
            return self.send_json(200, {"ok": True, "activity_id": conf["activity_id"]})
        self.send_json(404, {"error": "not_found"})


def main():
    ap = argparse.ArgumentParser(description="O4 基线发奖服务（含一个待修复的并发缺陷）")
    ap.add_argument("--host", default="127.0.0.1", help="监听地址（默认只监听本机）")
    ap.add_argument("--port", type=int, default=8000, help="监听端口（默认 8000）")
    ap.add_argument("--config", default=DEFAULT_CONFIG, help="启动时加载的活动配置（完整格式或最小格式）")
    a = ap.parse_args()
    try:
        with open(a.config, encoding="utf-8") as f:
            conf = parse_config(json.load(f))
    except (OSError, ValueError) as e:
        raise SystemExit("无法加载配置 %s：%s" % (a.config, e))
    srv = ThreadingHTTPServer((a.host, a.port), Handler)
    srv.daemon_threads = True
    srv.activity = Activity(conf)
    srv.reset_token = os.environ.get("O4_RESET_TOKEN") or None
    print("基线服务已启动：http://%s:%d   活动：%s   reset token：%s" % (
        a.host, a.port, conf["activity_id"], "已启用" if srv.reset_token else "未启用"))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
