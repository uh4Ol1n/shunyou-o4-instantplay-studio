"""瞬游工坊 · 通用透明抠图与画布对齐标准脚本（支持 RMBG-1.4 / rembg ONNX / 纯白底 FloodFill 自动降级）
用法：
  单张全身模特：python scripts/cutout_tool.py --input raw.png --output out.webp --mode model
  单张平铺单品：python scripts/cutout_tool.py --input raw.png --output out.webp --mode thumb
  单次加载批量：python scripts/cutout_tool.py --jobs-json jobs.json --backend auto
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import sys
import types
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")


def border_median_rgb(rgb: np.ndarray, strip: int = 12) -> np.ndarray:
    h, w = rgb.shape[:2]
    s = max(1, min(strip, h // 4, w // 4))
    samples = np.concatenate(
        [
            rgb[:s, :, :].reshape(-1, 3),
            rgb[-s:, :, :].reshape(-1, 3),
            rgb[:, :s, :].reshape(-1, 3),
            rgb[:, -s:, :].reshape(-1, 3),
        ],
        axis=0,
    )
    return np.median(samples, axis=0).astype(np.uint8)


def premul_resize_rgba(rgba: np.ndarray, new_w: int, new_h: int) -> np.ndarray:
    rgb = rgba[:, :, :3].astype(np.float32)
    a = rgba[:, :, 3:4].astype(np.float32) / 255.0
    pm_u8 = np.clip(np.round(rgb * a), 0, 255).astype(np.uint8)
    a_u8 = rgba[:, :, 3]
    pm_r = np.array(
        Image.fromarray(pm_u8, "RGB").resize((new_w, new_h), Image.Resampling.LANCZOS),
        dtype=np.float32,
    )
    a_r = np.array(
        Image.fromarray(a_u8, "L").resize((new_w, new_h), Image.Resampling.LANCZOS),
        dtype=np.float32,
    )
    out_rgb = np.zeros_like(pm_r)
    nz = a_r > 0.5
    out_rgb[nz] = np.clip(pm_r[nz] * (255.0 / a_r[nz, None]), 0.0, 255.0)
    out = np.zeros((new_h, new_w, 4), dtype=np.uint8)
    out[:, :, :3] = np.round(out_rgb).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(a_r), 0, 255).astype(np.uint8)
    out[out[:, :, 3] == 0] = (0, 0, 0, 0)
    return out


class MatteEngine:
    """统一 Alpha 推理引擎封装：优先 RMBG-1.4，次选 rembg ONNX，兜底纯色底 FloodFill。"""

    def __init__(self, backend: str = "auto", cache_dir: str | None = None) -> None:
        self.kind = "whitebg"
        self.rmbg = None
        self.rembg_remove = None
        self.rembg_session = None

        want = (backend or "auto").strip().lower()
        if want in ("auto", "rmbg"):
            if self._try_init_rmbg(cache_dir):
                self.kind = "rmbg"
                return
            if want == "rmbg":
                raise RuntimeError("RMBG-1.4 初始化失败（缺少 torch/huggingface_hub 或模型权重）")

        if want in ("auto", "rembg"):
            if self._try_init_rembg():
                self.kind = "rembg"
                return
            if want == "rembg":
                raise RuntimeError("rembg 初始化失败")

        self.kind = "whitebg"

    def _try_init_rmbg(self, cache_dir: str | None) -> bool:
        try:
            import torch
            from huggingface_hub import hf_hub_download

            device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
            kw = {"cache_dir": cache_dir} if cache_dir else {}
            py_path = hf_hub_download("briaai/RMBG-1.4", "briarmbg.py", **kw)
            hf_hub_download("briaai/RMBG-1.4", "MyConfig.py", **kw)
            util_path = hf_hub_download("briaai/RMBG-1.4", "utilities.py", **kw)
            pth_path = hf_hub_download("briaai/RMBG-1.4", "model.pth", **kw)
            snap_dir = os.path.dirname(py_path)
            pkg = types.ModuleType("_rmbg_pkg")
            pkg.__path__ = [snap_dir]
            sys.modules["_rmbg_pkg"] = pkg

            def _load(name: str, path: str):
                spec = importlib.util.spec_from_file_location(name, path)
                mod = importlib.util.module_from_spec(spec)
                sys.modules[name] = mod
                spec.loader.exec_module(mod)
                return mod

            _load("_rmbg_pkg.MyConfig", os.path.join(snap_dir, "MyConfig.py"))
            bria = _load("_rmbg_pkg.briarmbg", py_path)
            util = _load("_rmbg_pkg.utilities", util_path)
            net = bria.BriaRMBG()
            net.load_state_dict(torch.load(pth_path, map_location=device, weights_only=True))
            net.to(device).eval()
            self.rmbg = (torch, device, net, util.preprocess_image, util.postprocess_image)
            return True
        except Exception:
            return False

    def _try_init_rembg(self) -> bool:
        try:
            from rembg import new_session, remove

            self.rembg_remove = remove
            # 优先使用已缓存在本地的 u2net / isnet-general-use，减少离线等待
            u2net_home = Path(os.getenv("U2NET_HOME", str(Path.home() / ".u2net")))
            preferred = "u2net"
            for cand in ("isnet-general-use", "u2net", "u2netp"):
                if (u2net_home / f"{cand}.onnx").is_file():
                    preferred = cand
                    break
            self.rembg_session = new_session(preferred)
            return True
        except Exception:
            return False

    def infer_alpha(self, rgb: np.ndarray, bg: np.ndarray) -> np.ndarray:
        h, w = rgb.shape[:2]
        if self.kind == "rmbg":
            torch, device, net, preprocess_image, postprocess_image = self.rmbg
            side = max(h, w)
            pad_l, pad_t = (side - w) // 2, (side - h) // 2
            sq = np.empty((side, side, 3), dtype=np.uint8)
            sq[:, :] = bg
            sq[pad_t : pad_t + h, pad_l : pad_l + w] = rgb
            with torch.inference_mode():
                alpha_sq = postprocess_image(
                    net(preprocess_image(sq, [1024, 1024]).to(device))[0][0], [side, side]
                )
            return alpha_sq[pad_t : pad_t + h, pad_l : pad_l + w].astype(np.float32)

        if self.kind == "rembg":
            side = max(h, w)
            pad_l, pad_t = (side - w) // 2, (side - h) // 2
            sq = np.empty((side, side, 3), dtype=np.uint8)
            sq[:, :] = bg
            sq[pad_t : pad_t + h, pad_l : pad_l + w] = rgb
            sq_pil = Image.fromarray(sq, "RGB")
            mask_pil = self.rembg_remove(sq_pil, session=self.rembg_session, only_mask=True)
            alpha_sq = np.array(mask_pil.convert("L"), dtype=np.float32)
            if alpha_sq.shape[0] != side or alpha_sq.shape[1] != side:
                alpha_sq = np.array(
                    mask_pil.convert("L").resize((side, side), Image.Resampling.LANCZOS),
                    dtype=np.float32,
                )
            return alpha_sq[pad_t : pad_t + h, pad_l : pad_l + w]

        return white_bg_floodfill_alpha(rgb, bg)


def white_bg_floodfill_alpha(rgb: np.ndarray, bg: np.ndarray) -> np.ndarray:
    """纯白/纯色棚拍底快速去底（四边多点 FloodFill，绝不伤衣物内部白色图案）。"""
    h, w = rgb.shape[:2]
    diff = np.linalg.norm(rgb.astype(np.float32) - bg.astype(np.float32), axis=2)
    bg_cand = (diff < 28.0).astype(np.uint8)
    ff = bg_cand.copy()
    mask = np.zeros((h + 2, w + 2), dtype=np.uint8)

    # 沿四边每 4px 发起一次 floodFill，标记所有连通到边缘的外部背景
    for x in range(0, w, 4):
        if ff[0, x] == 1:
            cv2.floodFill(ff, mask, (x, 0), 2)
        if ff[h - 1, x] == 1:
            cv2.floodFill(ff, mask, (x, h - 1), 2)
    for y in range(0, h, 4):
        if ff[y, 0] == 1:
            cv2.floodFill(ff, mask, (0, y), 2)
        if ff[y, w - 1] == 1:
            cv2.floodFill(ff, mask, (w - 1, y), 2)

    fg_bin = (ff != 2).astype(np.uint8)
    # 边缘柔化 + 内部腐蚀保持 255
    alpha = (fg_bin * 255).astype(np.uint8)
    blurred = cv2.GaussianBlur(alpha, (3, 3), 0.6)
    inner = cv2.erode(fg_bin, np.ones((3, 3), np.uint8)) > 0
    out = blurred.astype(np.float32)
    out[inner] = 255.0
    return out


def process_one(engine: MatteEngine, src: Path, dst: Path, mode: str) -> dict:
    raw_im = Image.open(src)
    if raw_im.mode == "RGBA":
        rgba_raw = np.array(raw_im)
        # 若上传图本身已经是透明底单品图且透明区域充分，直接保留原 Alpha 做对齐与去污染
        if mode == "thumb" and np.mean(rgba_raw[:, :, 3] < 10) > 0.12:
            rgb = rgba_raw[:, :, :3].copy()
            alpha = rgba_raw[:, :, 3].astype(np.float32)
            bg = np.array([255, 255, 255], dtype=np.uint8)
            skip_infer = True
        else:
            # 合成纯白底后统一推理
            a_f = rgba_raw[:, :, 3:4].astype(np.float32) / 255.0
            rgb = np.clip(
                np.round(rgba_raw[:, :, :3].astype(np.float32) * a_f + 255.0 * (1.0 - a_f)),
                0,
                255,
            ).astype(np.uint8)
            bg = border_median_rgb(rgb, strip=12)
            skip_infer = False
    else:
        rgb = np.array(raw_im.convert("RGB"))
        bg = border_median_rgb(rgb, strip=12)
        skip_infer = False

    h, w = rgb.shape[:2]

    if not skip_infer:
        # 1. 等比正方形留白 + 主推理
        alpha = engine.infer_alpha(rgb, bg)

        # 2. 全身模特额外做头部局部放大二次推理融合（仅神经网络引擎需要）
        if mode == "model" and engine.kind in ("rmbg", "rembg"):
            crop_sz = min(384, w, h)
            hx0 = max(0, (w - crop_sz) // 2)
            head_crop = rgb[0:crop_sz, hx0 : hx0 + crop_sz]
            alpha_head = engine.infer_alpha(head_crop, bg)
            sub = alpha[0:crop_sz, hx0 : hx0 + crop_sz]
            blend_end, taper = min(260, crop_sz), 40
            for y in range(blend_end):
                wt = 0.60 if y < blend_end - taper else 0.60 * (blend_end - y) / float(taper)
                sub[y, :] = sub[y, :] * (1.0 - wt) + alpha_head[y, :] * wt
            alpha[0:crop_sz, hx0 : hx0 + crop_sz] = sub

    # 3. 去薄雾 + 仅保留最大连通域
    alpha_u8 = np.clip(np.round(alpha), 0, 255).astype(np.uint8)
    alpha_u8[alpha_u8 < 14] = 0
    n, labels, stats, _ = cv2.connectedComponentsWithStats((alpha_u8 > 12).astype(np.uint8), connectivity=8)
    if n > 1:
        if mode == "model":
            main_id = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
            main_mask = labels == main_id
            dil_keep = cv2.dilate(main_mask.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
            alpha_u8[~dil_keep] = 0
            alpha_u8[(~main_mask) & (alpha_u8 > 14)] = 0
        else:
            min_area = max(24, (w * h) // 1500)
            keep_mask = np.zeros((h, w), dtype=bool)
            for cid in range(1, n):
                if int(stats[cid, cv2.CC_STAT_AREA]) >= min_area:
                    keep_mask |= labels == cid
            if not keep_mask.any():
                main_id = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
                keep_mask = labels == main_id
            dil_keep = cv2.dilate(keep_mask.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
            alpha_u8[~dil_keep] = 0

    # 4. 最近核心前景色彩去污染（仅作用于外层半透明/白灰边缘，绝不伤内部浅色细节）
    core_fg = cv2.erode((alpha_u8 >= 245).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    cur_rgb = rgb.copy()
    if core_fg.any():
        _, indices = distance_transform_edt(~core_fg, return_indices=True)
        nearest_rgb = rgb[indices[0], indices[1]]
        core_lum = nearest_rgb.astype(np.float32).mean(axis=2)
        cur_lum = cur_rgb.astype(np.float32).mean(axis=2)
        cur_chroma = cur_rgb.astype(np.float32).max(axis=2) - cur_rgb.astype(np.float32).min(axis=2)
        bg_lum = float(bg.astype(np.float32).mean())
        semi = (alpha_u8 > 0) & (alpha_u8 < 245)
        outer_2px = (alpha_u8 > 0) & ~(cv2.erode((alpha_u8 > 0).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
        outer_4px = (alpha_u8 > 0) & ~(cv2.erode((alpha_u8 > 0).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)
        halo = outer_2px & (cur_lum > min(168.0, bg_lum - 55.0)) & (cur_chroma < 26.0) & (core_lum < 140.0)
        decontam = (semi & outer_4px) | halo
        cur_rgb[decontam] = nearest_rgb[decontam]

    rgba = np.dstack([cur_rgb, alpha_u8])
    rgba[rgba[:, :, 3] == 0] = (0, 0, 0, 0)

    # 5. 紧致裁剪 + 预乘缩放 + 项目统一画布对齐
    ys, xs = np.where(rgba[:, :, 3] > 20)
    if len(ys) == 0 or len(xs) == 0:
        raise RuntimeError(f"抠图后前景为空: {src}")
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    crop = rgba[max(0, y0 - 4) : min(h, y1 + 5), max(0, x0 - 4) : min(w, x1 + 5)]

    if mode == "model":
        target_h, target_fg_h, target_y_top = 1080, 1037, 21
        scale = target_fg_h / float(y1 - y0 + 1)
        resized = premul_resize_rgba(crop, max(1, round(crop.shape[1] * scale)), max(1, round(crop.shape[0] * scale)))
        rys, rxs = np.where(resized[:, :, 3] > 20)
        ry0, ry1, rx0, rx1 = int(rys.min()), int(rys.max()), int(rxs.min()), int(rxs.max())
        rfg_w = rx1 - rx0 + 1
        canvas_w = 344 if rfg_w <= 332 else ((rfg_w + 16 + 7) // 8) * 8
        canvas = np.zeros((target_h, canvas_w, 4), dtype=np.uint8)
        paste_y, paste_x = target_y_top - ry0, (canvas_w - rfg_w) // 2 - rx0
    else:
        canvas_w, target_h, target_fg_h, max_fg_w = 864, 1152, 1038, 800
        scale = min(target_fg_h / float(y1 - y0 + 1), max_fg_w / float(x1 - x0 + 1))
        resized = premul_resize_rgba(crop, max(1, round(crop.shape[1] * scale)), max(1, round(crop.shape[0] * scale)))
        rys, rxs = np.where(resized[:, :, 3] > 20)
        ry0, ry1, rx0, rx1 = int(rys.min()), int(rys.max()), int(rxs.min()), int(rxs.max())
        rfg_w, rfg_h = rx1 - rx0 + 1, ry1 - ry0 + 1
        canvas = np.zeros((target_h, canvas_w, 4), dtype=np.uint8)
        paste_y, paste_x = (target_h - rfg_h) // 2 - ry0, (canvas_w - rfg_w) // 2 - rx0

    sy0, sx0 = max(0, -paste_y), max(0, -paste_x)
    dy0, dx0 = max(0, paste_y), max(0, paste_x)
    ch = min(resized.shape[0] - sy0, target_h - dy0)
    cw = min(resized.shape[1] - sx0, canvas_w - dx0)
    canvas[dy0 : dy0 + ch, dx0 : dx0 + cw] = resized[sy0 : sy0 + ch, sx0 : sx0 + cw]
    canvas[canvas[:, :, 3] == 0] = (0, 0, 0, 0)

    # 6. 无损 exact=True 保存 + 校验 bleed == 0
    dst.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(canvas, "RGBA").save(dst, "WEBP", lossless=True, exact=True)
    bleed = int(np.count_nonzero(canvas[:, :, :3][canvas[:, :, 3] == 0]))
    return {
        "output": str(dst),
        "width": canvas_w,
        "height": target_h,
        "bleed": bleed,
        "backend": engine.kind,
    }


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--input", type=Path)
    p.add_argument("--output", type=Path)
    p.add_argument("--mode", choices=["model", "thumb", "whitejpg"], default="model")
    p.add_argument("--jobs-json", type=Path, help="批量任务 JSON 文件: [{input, output, mode}, ...]")
    p.add_argument("--backend", choices=["auto", "rmbg", "rembg", "whitebg"], default="auto")
    p.add_argument("--cache-dir", default=None)
    args = p.parse_args()

    if args.mode == "whitejpg" and args.input and args.output:
        raw_im = Image.open(args.input).convert("RGBA")
        bg_im = Image.new("RGBA", raw_im.size, (255, 255, 255, 255))
        comp = Image.alpha_composite(bg_im, raw_im).convert("RGB")
        # 限制最长边 1440px 保证传图速度与清晰度平衡
        if max(comp.size) > 1440:
            comp.thumbnail((1440, 1440), Image.Resampling.LANCZOS)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        comp.save(args.output, "JPEG", quality=92)
        print(json.dumps({"ok": True, "output": str(args.output)}, ensure_ascii=False))
        return

    engine = MatteEngine(backend=args.backend, cache_dir=args.cache_dir)
    if args.jobs_json:
        jobs = json.loads(args.jobs_json.read_text(encoding="utf-8"))
        results = []
        for job in jobs:
            res = process_one(engine, Path(job["input"]), Path(job["output"]), job.get("mode", "model"))
            results.append(res)
        print(json.dumps({"ok": True, "backend": engine.kind, "results": results}, ensure_ascii=False))
    else:
        if not args.input or not args.output:
            p.error("必须提供 --input 和 --output，或提供 --jobs-json")
        res = process_one(engine, args.input, args.output, args.mode)
        print(json.dumps({"ok": True, "backend": engine.kind, "results": [res]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
