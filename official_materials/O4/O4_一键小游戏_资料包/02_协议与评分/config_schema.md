# 活动配置说明（config_schema）

版本 V1.3，配套 `03_样例数据/activity_config.example.json`（完整示例）和 `activity_config.min.json`（最小格式）。

活动配置的内部格式由你自己设计，YAML、DSL、数据库表、可视化搭建器导出的 JSON 都可以。只有两条硬性要求：

1. 能导出 checker 使用的**最小字段**（第 2 节），供 `checker.py --config` 读取和 `/api/reset` 接收。
2. 评测输出 `eval_outputs/*.json` 的 `config` 中，被评分的字段使用第 1 节的名称和含义（见《执行与评分协议》3.1 节）。内部格式不同时，输出前转换一下即可。

## 1 字段

### 1.1 基本字段

标 ★ 的字段会被评分脚本读取。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `schema_version` | string | 否 | 配置协议版本 |
| `activity_id` | string | 是 | 活动唯一 ID |
| `source_prompt` | string | 否 | 生成这份配置的一句话需求原文，建议保留，便于追溯和复用 |
| ★ `gameplay` | string | 是 | 玩法类型，8 个标准值：`wheel` 转盘 / `scratch` 刮刮卡 / `checkin` 签到 / `group_buy` 拼团 / `quiz` 测试导购 / `mystery_box` 盲盒 / `calendar` 倒数日历 / `assist` 好友助力。每个值的含义和组合玩法的写法见 1.5.2 节；标准值覆盖不到的玩法用自定义字符串。这些值只是评测输出里的分类标签，不限制你的作品实际做什么玩法 |
| ★ `region` | string | 是 | 站点代码，**一个活动只对应一个站点**。取值见 `03_样例数据/sites.csv` 的 `region` 列，来源与规则见 1.5.1 节 |
| ★ `locales` | string[] | 是 | 支持的语言，BCP 47 语言标签，如 `ar`、`en`、`pt-BR`；来源见 1.5.1 节，评分比对见 1.6 节 |
| ★ `default_locale` | string | 是 | 默认语言，必须在 `locales` 中；需求没说时，可按 `sites.csv` 的 `main_locale` 补全并声明 |
| ★ `time_window.start` / `.end` | string | 是 | 带时区偏移的时间，RFC 3339 写法，如 `2026-11-27T00:00:00+00:00`（见 1.5.1 节），`start` 早于 `end` |
| ★ `time_window.timezone` | string | 是 | IANA 时区名，如 `Asia/Riyadh`；`start` / `end` 的偏移量要与该时区在当时的实际偏移一致，查法见 1.5.1 节 |
| ★ `limits.per_user_draws` | int ≥ 1 | 是 | 单用户可成功参与的基础次数，不含额外次数（见 1.4 节） |
| ★ `limits.per_user_wins` | int ≥ 0 或 null | 是 | 单用户最多中奖次数，`null` 表示不限 |
| ★ `limits.reset_period` | string | 是 | 次数重置周期，只有两个取值：`none` 整场累计 / `daily` 每天重置，语义见 1.4 节 |
| ★ `tiers[]` | array | 是 | 奖品档位，不含"未中奖"；排列顺序见 1.4 节 |
| ★ `tiers[].prize_id` | string | 是 | 档位 ID，活动内唯一 |
| ★ `tiers[].probability` | number [0,1] | 是 | 单次参与抽中该档的概率；各档之和 ≤ 1，剩余部分为未中奖 |
| ★ `tiers[].stock_total` | int ≥ 0 | 是 | 该档总库存，含追加的部分 |
| ★ `tiers[].reward.type` | string | 是 | 权益类型，5 个取值：`coupon` 优惠券 / `free_shipping` 免邮 / `points` 积分 / `gift` 实物小礼品 / `product` 指定商品优惠购，含义见 1.5.3 节 |
| ★ `tiers[].reward.value` | number | 是 | 按类型填写：`coupon` 写面值，`product` 写到手价，`points` 写积分数，`free_shipping` 和 `gift` 写 1（不参与评分） |
| ★ `tiers[].reward.currency` | string | 视情况 | ISO 4217 币种代码，如 `USD`、`AUD`；`coupon` 和 `product` 必填，取 `sites.csv` 中该站点的 `currency`；其他类型不写 |
| `tiers[].reward.min_spend` | number | 否 | 使用门槛，与 `currency` 同币种 |
| `tiers[].i18n.<locale>.name` | string | 否 | 各语言的奖品名称 |
| `tiers[].display` | object | 否 | 该档展示用的颜色、图标 |
| ★ `gameplay_rules` | object | 视玩法 | 玩法规则，标准键见 1.2 节 |
| ★ `assumptions` | array | 是 | 系统自行补全的参数，格式见 1.3 节；没有补全时写空数组 |
| `no_prize.i18n.<locale>.text` | string | 否 | 未中奖提示文案 |
| `copy.<locale>` | object | 否 | 活动标题、副标题、按钮、规则说明等文案 |
| `theme` | object | 否 | 视觉主题：`style` 风格关键词，`primary` / `secondary` / `background` / `text` 颜色，`rtl` 是否从右到左，`motifs` 装饰元素，`font_hint` 字体建议 |
| `ai` | object | 否 | 生成信息：生成系统、允许 AI 修改的字段、备注 |
| `compliance` | object | 否 | 是否公示概率、活动条款链接 |

### 1.2 `gameplay_rules` 标准键

评测只对照下表中的键。需求里提到的规则对应哪个键，就写哪个键；用不到的键不写。你可以在 `gameplay_rules` 中加入其他自定义键（例如补签次数、助力防刷限制），它们不参与对照，但会在运营可用性和体验评审中被看到。

| 键 | 类型 | 含义 | 例子 |
|---|---|---|---|
| `group_size` | int ≥ 2 | 成团所需人数 | "三个人成团" → 3 |
| `leader_bonus_draws` | int ≥ 0 | 团长额外获得的参与次数 | "团长多一次机会" → 1 |
| `share_bonus_draws` | int ≥ 0 | 分享后额外获得的参与次数 | "分享结果可以多抽一次" → 1 |
| `checkin_days_required` | int ≥ 1 | 获得抽奖资格所需的连续签到天数 | "连续签到 7 晚" → 7 |
| `invite_required` | int ≥ 1 | 获得权益所需的邀请或助力人数 | "邀请 5 个好友助力" → 5 |

### 1.3 `assumptions`：补全声明

需求没有说清、由系统自行补全的参数，每个写一条：

| 字段 | 类型 | 说明 |
|---|---|---|
| `path` | string | 被补全的字段路径，如 `time_window`、`limits.reset_period`、`tiers[0].stock_total`；一组档位同一字段一起补全时可写 `tiers[*].probability`，路径写法见 1.5.4 节 |
| `value` | string | 补全的取值，可以写成便于阅读的摘要，如 `"0.01 / 0.05 / 0.20 / 0.30"`，但必须和配置里的实际值一致 |
| `reason` | string | 为什么这样补全 |

写法参考完整示例的 `assumptions` 字段。

**考查范围**：补全声明一项（AI-03）只考查 ★ 字段中需求没给、配置里又必须有值的参数：

- `default_locale`（需求列了多种语言、但没说默认哪种时）；
- `time_window`（含 `start`、`end`、`timezone`）；
- `limits.per_user_draws`、`limits.per_user_wins`、`limits.reset_period`；
- 各档的 `probability`、`stock_total`、`reward`，以及需求没有点名的整档奖品；
- 需求所述玩法用到、但没给数值的 `gameplay_rules` 标准键。

`copy`、`theme`、`i18n`、`display`、`no_prize`、`ai`、`compliance` 和自定义字段不在考查范围，写不写都不影响这一项。

**粒度与抵扣**：

- `path` 可以写具体字段，也可以写上级路径或通配路径：`time_window` 覆盖其下全部子字段，`tiers[*].stock_total` 覆盖所有档位的库存，`tiers[2]` 覆盖第 3 档的全部字段。
- 不要用一条笼统的 `tiers` 代替各档概率、库存的声明，请分开写到 `tiers[*].probability`、`tiers[*].stock_total` 这一级。
- 需求里明确给出的值不要写进 `assumptions`。`path` 与某个明说的信息完全相同时（例如需求写了"每人 3 次"，却声明了 `limits.per_user_draws`），会抵扣这一项的得分；写上级或通配路径来说明其中没给的部分，不抵扣。
- 修改和复用类（M 类）输出的 `assumptions` 描述的是修改后的配置：沿用基准配置的声明时，受这次修改影响的 value 要同步更新为当前值。这种同步属于允许的联动修改。

### 1.4 约定

- **档位顺序**：`tiers[0]` 是最高一档，顺序按需求确定：
  1. 需求写了先后（"从高到低是 A、B、C""高档是 A，低档是 B""头奖 / 最高一档是 A"），严格按需求排；
  2. 需求只点名了最高一档，它放在 `tiers[0]`，其余档位的内容和顺序由系统决定，属于补全参数；
  3. 需求列了几种奖品但没说先后，顺序由系统决定并写进 `assumptions`。建议同类型按 `value` 从高到低，不同类型之间不做价值换算。

  评分按位置逐档对照，但只对照顺序已由需求确定的档位：评测需求集中凡是要逐档评分的，原文都会写明先后；顺序由系统决定的档位不按位置评分。
- **`reset_period: daily`**：按 `time_window.timezone` 所在时区的每天零点，把单用户的参与次数恢复为 `per_user_draws`；`per_user_wins` 仍按整场活动累计。如果你的玩法需要每日中奖上限，用自定义字段表达。checker 压测不涉及跨天。
- **额外次数**：
  - 定义：玩法中附加奖励（例如分享奖励、团长权益）自己的可领取次数上限，由你的玩法设计决定，可以按整场、每轮或每天计，单独计数，写在 `gameplay_rules` 中。`limits.per_user_draws` 只写基础次数，不含额外次数。
  - 附加奖励的形式：可以是与主玩法无关的奖励，也可以是多参与一次主玩法。属于后者时，这次参与怎么计入次数、是否受 `per_user_draws` 限制，要在你的玩法规则中写明。
  - 标准键与自定义键：标准键 `leader_bonus_draws`、`share_bonus_draws` 只用于"多参与一次主玩法"这类附加奖励；其他形式的附加奖励，以及奖励的计数周期，用自定义键表达，不参与评分比对。
- **进行中修改**：追加库存时，`stock_total` 写追加后的总数（例如 20 追加 30 写 50），不要另开字段。

### 1.5 标准与取值来源

本节说明每个需要按标准取值的字段遵循什么标准、本赛题接受哪些值、去哪里查。站点代码和币种以 `03_样例数据/sites.csv` 为准，币种会按 3.2 节核对；表中的主语言（`main_locale`）、常用语言（`locales`）和默认时区（`default_timezone`）是推荐的默认值，需求没说时可以直接采用，也可以按你的理由选其他合理的值，写进 `assumptions` 即可，评分不按这三列核对。不需要联网查询；表中的官方链接只供查证。

#### 1.5.1 代码与格式

| 字段 | 遵循的标准 | 本赛题的取值 | 官方来源 |
|---|---|---|---|
| `region` | 单一国家的站点用 ISO 3166-1 alpha-2 国家代码（2 位大写字母） | `sites.csv` 的 `region` 列；`aliases` 列是可接受的别名（`UK` 等同 `GB`，`KSA` 等同 `SA`）。`MENA`（中东与北非站）是本赛题自定义的跨国站点代码，不是 ISO 代码 | https://www.iso.org/iso-3166-country-codes.html |
| `reward.currency` | ISO 4217 字母代码（3 位大写字母） | `sites.csv` 中该站点的 `currency` 列；`MENA` 站统一用 `USD` | https://www.iso.org/iso-4217-currency-codes.html |
| `locales`、`default_locale`，以及 `copy`、`i18n` 的语言键 | BCP 47（RFC 5646）语言标签：主语言子标签是 ISO 639-1 两位小写字母，可以再加 `-` 和地区代码，如 `pt-BR`、`en-GB` | 各站点的主语言和常用语言见 `sites.csv` 的 `main_locale`、`locales` 列（多个值用 `\|` 分隔） | https://www.rfc-editor.org/info/bcp47 ；语言子标签注册表 https://www.iana.org/assignments/language-subtag-registry |
| `time_window.timezone` | IANA 时区数据库（tz database）中的时区名 | 需求写了城市或时区时用对应的时区名；没写时可以用 `sites.csv` 的 `default_timezone`，也可以按理由选该国的其他时区，都要写进 `assumptions`（`multi_timezone` 为 `true` 的站点横跨多个时区，更要说明） | https://www.iana.org/time-zones |
| `time_window.start` / `.end` | ISO 8601 的 RFC 3339 写法 | 推荐写成 `YYYY-MM-DDTHH:MM:SS±HH:MM`，例如 `2026-11-27T00:00:00+00:00`；必须带偏移，UTC 可以写 `Z`（基线服务在 Python 3.11 以下不支持 `Z`，用基线测试时请写 `+00:00`）；秒后面带 3 位或 6 位小数也可以（如 `2026-11-27T00:00:00.000Z`） | https://www.rfc-editor.org/rfc/rfc3339 |

- **偏移量怎么查**：Python 3.9 及以上自带 `zoneinfo`，例如 `datetime(2026, 11, 30, tzinfo=ZoneInfo("America/Toronto")).utcoffset()` 得到 −5 小时。Windows 上的 Python 不带时区数据，需要先 `pip install tzdata`（只用于你自己核对，作品不必依赖它）；没有时区数据时，`submission_check.py` 会跳过偏移核对，不会提示。
- **结束时刻**：`end` 是活动结束的时刻。"到 12 月 5 日"可以写 `2026-12-05T23:59:59+03:00`，也可以写次日零点 `2026-12-06T00:00:00+03:00`。
- **一个活动只对应一个站点**：需求同时点了几个站点时（例如"德国和法国站"），不要自己编一个合并代码；你的系统可以拆成几个活动，也可以向运营确认。评测输出里一条需求只能交一份配置。评测需求集中的 G 类和 M 类需求都只涉及一个站点；多站点需求只会作为 X 类出现，这时按《执行与评分协议》3.4 节输出 `clarification_required`，拆分方案可以写进 `questions` 请运营确认。`MENA` 本身就是一个站点，不属于这种情况。
- **表外的站点**：需求出现 `sites.csv` 里没有的国家时，`region` 按 ISO 3166-1 alpha-2 写，币种按 ISO 4217 写该国的法定货币。评测需求集只使用表内的站点。

#### 1.5.2 玩法（`gameplay`）

| 值 | 名称 | 含义 | 常用的 `gameplay_rules` 键 |
|---|---|---|---|
| `wheel` | 转盘 | 点一次转一次，指针停下的位置就是结果 | — |
| `scratch` | 刮刮卡 | 刮开涂层看结果 | — |
| `checkin` | 签到 | 按天签到累计天数，满足条件后获得参与机会或奖励 | `checkin_days_required` |
| `group_buy` | 拼团 | 凑够人数成团后一起开奖或享受权益 | `group_size`、`leader_bonus_draws` |
| `quiz` | 测试导购 | 用户答题，系统按作答给出结果或商品推荐，答完获得参与机会 | `share_bonus_draws`（分享结果有奖励时） |
| `mystery_box` | 盲盒 | 打开前看不到内容，打开后揭晓 | — |
| `calendar` | 倒数日历 | 按日期每天解锁一格，每格内容可以不同；和签到的区别是按日期开格，不要求连续 | — |
| `assist` | 好友助力 | 邀请好友助力，达到人数后获得权益 | `invite_required` |

**组合玩法**：抽奖、开奖、领券是所有玩法共用的发奖环节（都走 `POST /api/draw`），不单独算一种玩法。`gameplay` 写用户为了拿到结果主要做的那个动作，例如"签到 + 抽奖"写 `checkin`，"拼团 + 抽奖"写 `group_buy`，"测试 + 导购 + 抽奖"写 `quiz`，"好友助力 + 1 元购"写 `assist`。评测需求集中的每条需求都能按这条规则归到上表 8 个值之一；自定义字符串只用于标准值覆盖不到的练习玩法（例如"图片导购"）。

#### 1.5.3 权益类型（`reward.type`）

| 值 | 含义 | `value` | `currency` |
|---|---|---|---|
| `coupon` | 固定金额的优惠券，可以用 `min_spend` 设使用门槛 | 面值，50 美元券写 50 | 必填，站点币种 |
| `product` | 以活动价买到一件指定商品，例如"1 元购" | 到手价，1 元购写 1 | 必填，站点币种 |
| `points` | 平台积分 | 积分数，100 积分写 100 | 不写 |
| `free_shipping` | 免邮一次 | 写 1（不参与评分） | 不写 |
| `gift` | 实物小礼品 | 写 1（一份，不参与评分），礼品名称写在 `tiers[].i18n.<locale>.name` | 不写 |

- 百分比折扣券（如"8 折券"）不在本赛题范围内，评测需求集也不会出现。
- `product` 对应的商品 ID（`catalog.csv` 的 `item_id`）不是评分字段，可以写在自定义字段里，例如 `tiers[].reward.item_id`。
- `catalog.csv` 只有美元价（`price_usd`、`orig_price_usd`）。非美元站点展示目录商品时，直接显示美元价并标注 USD，不做汇率换算，本赛题不提供汇率。`product` 的活动价以需求给出的金额和站点币种为准。

#### 1.5.4 字段路径写法

`assumptions`、`manual_edits`、`changes`、`issues` 中的 `path`：

- 键名之间用 `.` 连接，数组下标写成 `[n]`，从 0 开始，例如 `limits.per_user_draws`、`tiers[0].stock_total`、`copy.pt-BR.title`；
- `[*]` 表示数组中的全部元素，可以用在 `assumptions`、`manual_edits`、`issues` 中；`changes` 必须写具体下标；
- 路径指向上级字段时，表示其下的全部子字段，例如 `time_window`。

#### 1.5.5 商业节点日期（2026 年）

| 节点 | 日期 |
|---|---|
| 双 11 | 11 月 11 日 |
| 黑五 | 11 月 27 日（11 月第 4 个星期四的次日） |
| 网一 | 11 月 30 日（黑五后的星期一） |
| 双 12 | 12 月 12 日 |
| 新年倒计时 | 以 12 月 31 日为最后一天，开始日期看需求 |
| 年末大促、周年庆、会员日、返校季、年中清仓 | 没有统一日期 |

需求只说了节点、没给具体日期时，`time_window` 属于补全参数，由系统决定并写进 `assumptions`，上表只供参考。评测需求集里要评分的日期，原文都会写明。

### 1.6 评分时的比对口径

需求里没写年份时，一律按 2026 年填写；评测对日期只对照月、日。

AI-01、AI-04 由脚本把你的输出和期望答案逐项对照，只对照需求里明说的信息。期望答案不公开，比对方式如下：

| 字段 | 比对方式 |
|---|---|
| `gameplay`、`limits.reset_period`、`reward.type`、`reward.currency` | 与期望值完全相同 |
| `region` | 不区分大小写；`sites.csv` 中 `aliases` 列的别名视为相同 |
| `locales` | 每项只取主语言子标签（`-` 前的部分，不区分大小写）组成集合，与期望集合相等：顺序不限，`pt` 与 `pt-BR` 视为相同，同一主语言写多个只算一个 |
| `default_locale` | 主语言子标签相同 |
| `time_window.timezone` | 只有需求写明城市或时区时才对照；同一时区的 IANA 别名都算对 |
| `time_window.start` / `.end` | 按字符串自带的偏移量取当地日期，与期望日期相同；`end` 写成次日 `00:00:00` 也算对 |
| `limits.per_user_draws`、`limits.per_user_wins`、`gameplay_rules.*`、`reward.value`、`stock_total` | 数值相等 |
| `tiers` 的长度 | 只有需求写明档数时才对照 |
| 各档内容 | 按 1.4 节的顺序逐档对照，只对照顺序已由需求确定的档位 |

## 2 checker 需要的最小字段

checker 只读取下表中的字段，两种写法任选其一：

| 含义 | 完整写法 | 最小写法（`/api/reset` 请求体就是这种格式） |
|---|---|---|
| 活动 ID | `activity_id` | 同左 |
| 单用户参与上限 | `limits.per_user_draws` | `per_user_draws` |
| 单用户中奖上限 | `limits.per_user_wins` | `per_user_wins` |
| 档位列表 | `tiers[].prize_id` / `probability` / `stock_total` | 同左 |
| 时间窗口 | `time_window.start` / `end` | 同左（checker 下发时会换成"当前时间前后"的窗口） |

最小格式示例（与 `activity_config.min.json` 相同，可直接作为 `--config`）：

```json
{
  "activity_id": "mena_yearend_wheel_2026",
  "per_user_draws": 3,
  "per_user_wins": 1,
  "time_window": {"start": "2026-11-20T00:00:00+03:00", "end": "2026-12-05T23:59:59+03:00"},
  "tiers": [
    {"prize_id": "T1_COUPON_50", "probability": 0.01, "stock_total": 20},
    {"prize_id": "T2_COUPON_15", "probability": 0.05, "stock_total": 150},
    {"prize_id": "T3_FREESHIP", "probability": 0.2, "stock_total": 800},
    {"prize_id": "T4_POINTS_100", "probability": 0.3, "stock_total": 3000}
  ]
}
```

如果你的系统用自己的协议，请提供导出脚本或导出按钮，把活动导出为上面的格式。

## 3 校验规则

### 3.1 checker 读取配置时检查

- `per_user_draws` 是 ≥ 1 的整数；`per_user_wins` 是 ≥ 0 的整数或 `null`；
- `tiers` 非空，`prize_id` 唯一，`probability` ≥ 0 且总和 ≤ 1，`stock_total` ≥ 0。

不满足时 checker 直接报错退出，不会开始压测。

checker 只做以上基本检查，非数值的概率、空的 `prize_id`、用 `true`/`false` 写的次数等非法值不一定能拦下；配置是否合法以 3.2 节和 `submission_check.py` 的检查结果为准。

### 3.2 评测输出还需要满足

以下是配置本身的合法性要求，你的系统应在运营确认之前就拦下不满足的配置：

- 满足 3.1 节全部规则；
- `time_window.start` 早于 `end`，偏移量与 `timezone` 一致；
- `default_locale` 在 `locales` 中，`copy`、`i18n` 中出现的语言也在 `locales` 中；
- `per_user_wins` 不为 `null` 时不大于参与次数上限；
- `coupon` 和 `product` 类奖品带 `currency`，且与 `sites.csv` 中该站点的 `currency` 一致（表外站点不核对）；
- `assumptions` 中每条的 `value` 与配置实际值一致。

## 4 `/api/reset` 与导出

- `/api/reset` 只需要接受第 2 节的最小字段，在你的完整协议外写一层很薄的适配即可。
- 收到的配置不合法时返回 400，并说明原因。
- 如果启用令牌，令牌通过环境变量注入，不写进源码和配置文件；`submission.json` 中只写变量名，不写值。详见《执行与评分协议》1.3 节。
- 不实现 `/api/reset` 时，用 `checker.py --dump-configs` 导出场景配置后分场景启动服务，做法见《执行与评分协议》2.4 节。

## 5 设计建议（非强制）

- 把"AI 生成的草稿"和"运营确认后生效的配置"分开：AI 产出草稿 → 结构化校验（概率之和、库存、时间、预算）→ 预览 → 运营确认 → 生效，并保留版本，便于回滚。
- 活动**进行中**的修改（追加库存、调整上限、延长时间）和新建活动语义不同：已发放数量和用户记录应当保留。想清楚你的系统怎么处理。
- 多语言文案建议由 AI 生成后，请懂该语言的人看一眼；阿拉伯语等从右到左书写的语言，注意页面的排版方向。
