# 玩法设计卡 — OOTD 穿搭猜价拆礼盒（`ootd_price_box`）

## 基本信息

| 项目 | 内容 |
|---|---|
| 玩法名称 | OOTD 穿搭猜价拆礼盒（3D 人台分层换装 + 猜折后价 + 拆礼盒） |
| 玩法类型（`gameplay` 取值） | `quiz`（导购猜价互动，前端主题模板 `ootd_price_box`） |
| 演示用的活动配置 | `eval_outputs/G01.json` / 预置演示活动 `demo_ootd_blackfriday_2026` |

## 1 目标用户与场景

- 内容：面向年末大促及站点会员日期间浏览快时尚单品的跨境电商消费者（如美国站、新加坡站、中东与北非站年轻服饰用户）。用户在移动端（375px 窄屏）或桌面端打开活动页，希望快速挑选合适穿搭并获取满减券或免邮权益。
- 证据：后端配置与商品池见 `src/src/main/java/com/o4/ootd/service/ActivityManagerService.java`（lines 54-95）及 `src/src/main/java/com/o4/ootd/service/DataCatalogService.java`；前端页面截图/视频时间段待同学 B 完成 H5 后补充。

## 2 核心玩法与一轮流程

- 内容：一轮游戏控制在 3 步以内：
  1. **换装**：消费者在 3D 人台上通过 `GET /api/outfits` 获取的 6–7 套精选 `outfitSets` 一键套穿（如「质感通勤摩登套装」「派对闪耀星光套装」），或在 `featuredItems` 中按 `slot`（`TOP`/`BOTTOM`/`SHOES`/`ACCESSORY`）自由混搭（界面仅展示原价与色系 `colorHex`）。
  2. **猜价**：拖动价格滑块猜测整套大促折后总价，点击确认后揭晓真实折后总价（`promoTotalUsd`）与直省金额，并获颁 S/A/B 级「时尚神价猎手」称号。
  3. **拆礼盒**：点击拆礼盒按钮调用 `POST /api/draw`，实时消耗 1 次机会并展示中奖/未中奖结果与剩余次数。
- 证据：`src/src/main/java/com/o4/ootd/controller/ActivityController.java`（`GET /api/outfits`）、`src/src/main/java/com/o4/ootd/controller/DrawController.java`（`POST /api/draw`）；前端演示视频时间段待同学 B 补充。

## 3 吸引力来源

- 内容：结合「视觉换装掌控感」与「价格竞猜期待感」——通过官方 `catalog.csv` 的 60 件虚构时尚单品与 12 种颜色十六进制映射（`colorHex`），让消费者在抽奖前先预览整套上身配色并猜价格区间；不论是否中奖，猜价环节都会先给出直省金额与个性时尚称号，避免纯概率按钮带来的单调感。
- 证据：`src/src/main/java/com/o4/ootd/service/DataCatalogService.java`（`curateOutfitSets` 与 `colorHex` 映射）；前端界面证据待同学 B 补充。

## 4 奖励设计

- 内容：沿用标准多档奖池结构（如 `demo_ootd_blackfriday_2026` 设 3 档：5% 50 美元满减券 50 张、20% 15 美元无门槛券 200 张、35% 免邮 800 张，总中奖率 60%、未中奖 40%；各档库存独立扣减、耗尽不回落）。高价值头奖制造惊喜感，高频免邮与中小额体验券提高命中体验；未中奖用户仍可获得已搭配穿搭的折后省钱清单与称号。
- 证据：`src/src/main/java/com/o4/ootd/engine/ActivityRuntime.java`（lines 179-212，严格按配置概率单次采样与 CAS 扣减，不回落、不归一化）。

## 5 结果反馈与情绪承接

- 内容：
  - **中奖**：展示具体奖品名称（与 `tiers[].i18n` 一致）与面额/使用门槛，提示可直接叠加刚刚搭配的 OOTD 单品使用。
  - **未中奖**：承接以「时尚省钱清单」与「再换一套试试看」引导（在仍有 `remaining_chances > 0` 时鼓励换装再猜一次）。
  - **次数用完（HTTP 429）**：明确提示今日/本场次数已用完（`remaining_chances: 0`），引导保存当前穿搭清单。
  - **奖品已抢光（`remaining == 0`）**：奖池公示栏实时显示「已抢光」，后端对应档位返回 `prize_id: null` 且不回落其他档。
- 证据：`src/src/main/java/com/o4/ootd/engine/ActivityRuntime.java`（lines 141-200、`detailView()` lines 231-265）；前端截图/视频待同学 B 补充。

## 6 回访与分享

- 内容：支持生成包含所选单品组合、折后直省金额与「时尚神价猎手」称号的 OOTD 种草清单卡；分享后朋友打开活动页可试穿同款或自己混搭比拼猜价准确度；若活动配置 `reset_period: "daily"`，次日按活动当地时区零点自动刷新参与次数，驱动次日回访。
- 证据：`src/src/main/java/com/o4/ootd/engine/ActivityRuntime.java`（lines 151-163 按活动 `zoneId` 分日重置次数）；前端分享卡证据待同学 B 补充。

## 7 公平与透明

- 内容：后端 `GET /api/activities/{id}` 与 `GET /api/stats` 实时公开各档 `probability`、`stock_total`、`issued`、`remaining` 及 `ruleSummary`（如「综合中奖率 60%，各档名额抢完即止、不回落」）。穿搭与猜价仅影响前端称号，完全解耦于 `POST /api/draw` 官方概率与库存逻辑；AI 生成文案严禁许诺未抽中的奖品，并经合规扫描拦截真实品牌与敏感词。
- 证据：`src/src/main/java/com/o4/ootd/service/AiConfigEngineService.java`（合规拦截与 `ruleSummary` 生成）、`src/src/main/java/com/o4/ootd/engine/ActivityRuntime.java`（lines 141-212）。

## 8 异常与边界状态

- 内容：
  - **活动未开始 / 已结束**：`POST /api/draw` 返回 HTTP 403（`activity_not_open`）且不消耗次数；`detailView()` 返回 `windowStatus`（`NOT_STARTED` / `ENDED` / `ACTIVE`）。
  - **网络或服务出错 / 重复点击**：前端按钮在请求返回前锁定加载态防连点；后端对同一 `user_id` 加 `synchronized(userState)` 分段锁保证并发连点不穿透次数上限。
  - **375px 手机窄屏**：前端单列自适应布局，截图证据待同学 B 补充。
- 证据：`src/src/main/java/com/o4/ootd/engine/ActivityRuntime.java`（lines 142-175）、`src/src/main/java/com/o4/ootd/controller/DrawController.java`（lines 44-67）。

---

## 附：与常见玩法的差异（选填）

| 差异点 | 和常见玩法相比 | 证据 |
|---|---|---|
| 3D 人台分层换装 + 猜折后价 | 传统转盘/刮刮卡只有机械点击抽奖；本玩法结合官方 `catalog.csv` 60 件单品 `slot`/`colorHex` 与 `GET /api/outfits` 6–7 套精选套装，先互动搭衣猜价再拆礼盒，同时严守抽奖概率与玩法完全解耦 | `src/src/main/java/com/o4/ootd/controller/ActivityController.java`（`GET /api/outfits`） |
