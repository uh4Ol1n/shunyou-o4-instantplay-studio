# 玩法设计卡 — OOTD 穿搭猜价拆礼盒（`ootd_price_box`）

## 基本信息

| 项目 | 内容 |
|---|---|
| 玩法名称 | OOTD 穿搭猜价拆礼盒（男/女双模透明真人实拍换装 + 猜折后价 + 拆礼盒） |
| 玩法类型（`gameplay` 取值） | `quiz`（导购猜价互动，前端主题模板 `ootd_price_box`） |
| 演示用的活动配置 | `eval_outputs/G01.json` / 预置演示活动 `demo_ootd_blackfriday_2026` |

## 1 目标用户与场景

- 内容：面向年末大促及站点会员日期间浏览快时尚单品的跨境电商消费者（如美国站、新加坡站、中东与北非站用户）。用户在手机端（`375×812` 窄屏）或桌面端打开双层沉浸式活动页 `play.html`（底层 2 列商城导购流，前景半透明锁定 `100dvh` 试衣舞台，下方内置椭圆 split 风格「男 / 女」切换开关），希望 3 秒内看懂玩法、在逼真试穿体验中快速搭配心仪穿搭并参与抽取满减券或免邮权益。
- 证据：`src/src/main/java/com/o4/ootd/service/ActivityManagerService.java`（lines 54–96）、`src/src/main/resources/static/play.html`、首屏截图 `screenshots/CX-E01.png`、375px 窄屏截图 `screenshots/CX-E11.png`。

## 2 核心玩法与一轮流程

- 内容：一轮游戏严格控制在 3 步：
  1. **双模换装**：页面通过 `GET /api/activities/{id}`（或 `/api/activities/active`）拉取配置与 `h5_config`（后端同步提供 `GET /api/outfits`），支持「男 / 女」一键切换且按性别自动联动衣架：
     - **女模模式（默认）**：中央呈现透明底真人棚拍女模（16 张 3×3 完整状态矩阵 + 本地 ISNet 透明抠图与发丝边缘去灰污精修 + 统一外接框零位移 220ms 交叉淡入淡出），左右衣架陈列 3 件上衣（`C004`/`C008`/`C003`）+ 3 件下装（`C002`/`C006`/`C062`）共 6 张白底紧贴裁边独立实拍服装卡（同步作为拖拽幽灵图），支持点击上/下半身直接脱衣与「✨一键穿搭」循环轮换 3 套女模专属搭配；
     - **男模模式**：同步内置 16 张透明真人实拍 Lookbook（`assets/tryon-male/`，与女模等比同体量对齐）+ 6 张独立实拍服装卡（上衣 `C013`/`C014`/`C018` × 下装 `M002`/`C012`/`C016`）与专属「✨一键穿搭」，底层保留 2.5D 矢量人台兜底；切性别时自动清理不兼容槽位并联动背景分类高亮。
     - 两种模式换装前均严格只展示吊牌原价，隐藏大促折后价。
  2. **猜价**：左右衣品就位后解锁底部滑块，拖动猜测整套大促折后总价并点击「确认」，弹窗揭晓真实折后价与直省金额，在礼盒上方独立放大展示分级配色徽章（S 级橙色「火眼金睛神价猎手」、A 级紫色「时尚捡漏达人」、B 级蓝色「潜力穿搭玩家」）。
  3. **拆礼盒**：点击「打开礼盒」调用 `POST /api/draw`，显示加载摇晃态并实时消耗 1 次机会，展示中奖券面/未中奖省钱清单、「复制/分享穿搭战绩」与更新后的「剩 X 次」。
- 证据：`src/src/main/java/com/o4/ootd/controller/ActivityController.java`（lines 60–68, 213–236）、`src/src/main/java/com/o4/ootd/controller/DrawController.java`（lines 43–68）、`src/src/main/resources/static/js/play-app.js`、`src/src/main/resources/static/js/mannequin.js`、`screenshots/CX-E01.png`、`screenshots/CX-E03.png`、`screenshots/CX-E04.png`、`screenshots/CX-E10.png`、`screenshots/CX-E11.png`。

## 3 吸引力来源

- 内容：以「双模真实换装掌控感 + 价格盲盒揭晓期待感」替代单调转盘：女模（`assets/tryon/`）与男模（`assets/tryon-male/`）双模均内置 16 张像素级锁定姿势/光影的透明真人实拍 Lookbook 与 6 张独立服装卡（共 32 张全状态透明实拍 + 12 张单品图），搭配 3D 水平微倾视差与柔和脚底投影，同时保留 2.5D 矢量人台底层兼容，彻底告别传统剪纸感；无论礼盒是否中奖，确认猜价后均立即在礼盒上方以独立 S/A/B 级徽章揭晓大促直省金额与时尚称号，让每次试穿都有即时反馈。
- 证据：`src/src/main/java/com/o4/ootd/service/DataCatalogService.java`（lines 37–241）、`src/src/main/resources/static/js/mannequin.js`、`src/src/main/resources/static/assets/tryon/`、`src/src/main/resources/static/assets/tryon-male/`、`screenshots/CX-E01.png`、`screenshots/CX-E04.png`、`screenshots/CX-E11.png`。

## 4 奖励设计

- 内容：以 `demo_ootd_blackfriday_2026` 为例，奖池设 3 档、每位模拟用户整场 3 次机会且最多中奖 1 次：T1 `USD 50 虚构大促满减券`（概率 5%、库存 50 张、`min_spend: 99.0`）、T2 `USD 15 虚构无门槛体验券`（概率 20%、库存 200 张、`min_spend: 49.0`）、T3 `虚构免邮权益一次`（概率 35%、库存 800 张），综合中奖率 60%（其余 40% 为未中奖），各档独立 CAS 扣减、耗尽不回落。高面额满减券制造头奖期待，高频体验券与免邮提升获得感；未中奖用户仍可获得已搭配单品的逐件省钱清单与穿搭称号。
- 证据：`src/src/main/java/com/o4/ootd/service/ActivityManagerService.java`（lines 64–78）、`src/src/main/java/com/o4/ootd/engine/ActivityRuntime.java`（lines 177–212）、`screenshots/CX-E02.png`、`screenshots/CX-E05.png`。

## 5 结果反馈与情绪承接

- 内容：
  - **中奖**：展示配置一致的 `prize_name`、面额、使用门槛及「可用于刚搭配的穿搭单品（本套大促直省 $XX.XX）」，支持「收下并再搭一套」与「复制/分享穿搭战绩」，同步写入「🎁中奖记录」弹窗。
  - **未中奖**：卡片展示暖心鼓励、刚锁定的穿搭单品逐件原价→折后价省钱明细、「复制/分享穿搭战绩」及「再搭一套试试」。
  - **次数用完（HTTP 429）**：底栏显示「剩 0 次」，礼盒按钮置灰「本场机会已用完」，顶部与弹窗内提示继续免费试穿。
  - **奖品已抢光（`remaining === 0`）**：打开「奖池概率」弹窗实时显示「已抢光」红色徽章与「实时剩余：0」，后端对应档位返回 `prize_id: null` 且不回落其他档。
- 证据：`src/src/main/java/com/o4/ootd/engine/ActivityRuntime.java`（lines 141–200, 231–269）、`screenshots/CX-E04.png`、`screenshots/CX-E05.png`、`screenshots/CX-E06.png`、`screenshots/CX-E08.png`。

## 6 回访与分享

- 内容：结果卡片内置「复制/分享穿搭战绩」按钮，一键复制（剪贴板受限时自动提供可选中文本兜底）包含所选穿搭单品、原价→折后直省金额、S/A/B 猜价评级及真实开盒结果的战绩卡，好友打开活动页可通过「✨一键穿搭」或自由混搭比拼猜价；玩家可随时点击「🎁中奖记录」回看已获得礼券；当活动配置 `reset_period: "daily"` 时，后端按活动 `zoneId` 跨日自动清零 `drawsUsed`，驱动次日回访。
- 证据：`src/src/main/java/com/o4/ootd/engine/ActivityRuntime.java`（lines 151–163）、`src/src/main/resources/static/js/play-app.js`、`screenshots/CX-E03.png`、`screenshots/CX-E04.png`、`screenshots/CX-E05.png`。

## 7 公平与透明

- 内容：底栏「奖池概率」弹窗实时展示 `GET /api/activities/{id}` 返回的 `ruleSummary`、各档 `probability`、`stock_total`、`remaining` 及「未中奖概率」说明，并明确声明「猜价准度仅决定称号，不影响礼盒真实中奖概率」；前端文案严格使用「有机会赢大促券」，零任何许诺中奖词汇；后端 AI 引擎在生成与修改环节校验拦截真实品牌、个人隐私及合规禁用词。
- 证据：`src/src/main/java/com/o4/ootd/service/AiConfigEngineService.java`（lines 98–111, 1521–1560, 2466–2510）、`screenshots/CX-E02.png`、`screenshots/CX-E12.png`。

## 8 异常与边界状态

- 内容：
  - **活动未开始 / 已结束（HTTP 403）**：`POST /api/draw` 返回 403（`活动尚未开始` / `活动已结束`）且不扣次数；前端展示顶部警示横幅「活动未开始 / 活动已结束」并锁定礼盒按钮（「活动未开始，暂不可开」/「活动已结束，暂不可开」）。
  - **网络或服务出错（500 / 断网）**：前端展示「网络开小差了，请点击重试（不会误扣次数或虚报中奖）」，提供「重新拆礼盒」与「刷新状态」按钮，确保不误扣次数、不虚报中奖。
  - **防重复点击**：请求返回前禁用 `#gift-box-btn` 与礼盒图标并显示「正在开启礼盒...」摇晃态；后端对 `user_id` 加 `synchronized(userState)` 分段锁防止并发穿透上限。
  - **375px 手机窄屏**：`100dvh` 锁定三列布局与可换行底栏胶囊按钮，无横向滚动条、无文字截断或重叠。
- 证据：`src/src/main/java/com/o4/ootd/engine/ActivityRuntime.java`（lines 142–192）、`src/src/main/java/com/o4/ootd/controller/DrawController.java`（lines 43–68）、`screenshots/CX-E07.png`、`screenshots/CX-E09.png`、`screenshots/CX-E10.png`、`screenshots/CX-E11.png`。

---

## 附：与常见玩法的差异（选填）

| 差异点 | 和常见玩法相比 | 证据 |
|---|---|---|
| 男/女双模透明真人实拍换装 + 猜价分层反馈 | 传统转盘/刮刮卡只有单调点击抽奖；本玩法女模与男模均升级为 16 张透明真人实拍试穿 + 6 张独立单品衣架一键切换（并保留 2.5D 矢量人台底层兼容），结合「✨一键穿搭」、折后价竞猜 S/A/B 级称号徽章与「复制/分享穿搭战绩」，同时保持抽奖概率与玩法严格解耦 | `src/src/main/java/com/o4/ootd/service/DataCatalogService.java`（lines 210–241）、`src/src/main/resources/static/play.html`、`src/src/main/resources/static/js/mannequin.js`、`src/src/main/resources/static/assets/tryon/`、`src/src/main/resources/static/assets/tryon-male/`、`screenshots/CX-E01.png`、`screenshots/CX-E04.png`、`screenshots/CX-E11.png` |
