// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.model.ActivityModels.ActivityConfig;
import com.o4.ootd.model.ActivityModels.ActivityVersion;
import com.o4.ootd.model.ActivityModels.AssumptionItem;
import com.o4.ootd.model.ActivityModels.H5Config;
import com.o4.ootd.model.ActivityModels.H5Theme;
import com.o4.ootd.model.ActivityModels.Limits;
import com.o4.ootd.model.ActivityModels.Reward;
import com.o4.ootd.model.ActivityModels.TierConfig;
import com.o4.ootd.model.ActivityModels.TimeWindow;
import com.o4.ootd.model.AiModels.AiDraftRecord;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Service;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 活动注册表与生命周期管理服务：
 * - 开机自动预置可试玩演示活动 demo_ootd_blackfriday_2026；
 * - 支持官方 /api/reset 替换当前运行态活动；
 * - 支持多活动详情查看、版本历史记录与回滚。
 */
@Service
public class ActivityManagerService {

    private final DataCatalogService catalogService;
    private final RewardLedgerService rewardLedgerService;
    private final ConcurrentHashMap<String, ActivityRuntime> runtimes = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, List<ActivityVersion>> versionHistory = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Integer> activeVersions = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AiDraftRecord> drafts = new ConcurrentHashMap<>();
    private volatile String activeActivityId;

    public ActivityManagerService(DataCatalogService catalogService, RewardLedgerService rewardLedgerService) {
        this.catalogService = catalogService;
        this.rewardLedgerService = rewardLedgerService;
    }

    @PostConstruct
    public void seedDemoActivity() {
        ActivityConfig demo = new ActivityConfig(
                "o4-v1",
                "demo_ootd_blackfriday_2026",
                "美国站年末狂欢大促，做一场 3 次机会的 OOTD 穿搭拆礼盒活动",
                "quiz",
                "US",
                List.of("en"),
                "en",
                new TimeWindow("2026-01-01T00:00:00-05:00", "2026-12-31T23:59:59-05:00", "America/New_York"),
                new Limits(3, 1, "none"),
                List.of(
                        new TierConfig("T1_COUPON_50", 0.05, 50,
                                new Reward("coupon", 50, "USD", 99.0),
                                Map.of("en", Map.of("name", "USD 50 虚构大促满减券")),
                                Map.of("color", "#FF2D6F")),
                        new TierConfig("T2_COUPON_15", 0.20, 200,
                                new Reward("coupon", 15, "USD", 49.0),
                                Map.of("en", Map.of("name", "USD 15 虚构无门槛体验券")),
                                Map.of("color", "#C9A227")),
                        new TierConfig("T3_FREESHIP", 0.35, 800,
                                new Reward("free_shipping", 1, null, null),
                                Map.of("en", Map.of("name", "虚构免邮权益一次")),
                                Map.of("color", "#1F5C4A"))
                ),
                Map.of(),
                List.of(
                        new AssumptionItem("time_window.timezone", "America/New_York", "美国站默认使用纽约时间"),
                        new AssumptionItem("limits.reset_period", "none", "需求未指定每日重置，按整场累计")
                ),
                "【美国站 · 2026-01-01 至 2026-12-31】每位模拟用户整场可参与 3 次、最多中奖 1 次；奖池共 3 档，综合中奖率 60%（其余 40% 为未中奖），各档名额抢完即止、不回落。",
                new H5Config(
                        "ootd_price_box",
                        "黑五派对穿搭 · 选 2 件单品并猜大促折后总价",
                        "优先挑选「派对」或「大促爆款」标签单品，猜中折后价区间解锁「时尚神价猎手」海报，再拆礼盒领券！",
                        new H5Theme("#FF2D6F", "#1A1A2E", "gradient-dark"),
                        2,
                        catalogService.pickFeaturedItems("派对", 6),
                        catalogService.curateOutfitSets(7)
                )
        );
        registerNewActivity(demo, "系统启动预置演示活动", true);
    }

    public void registerNewActivity(ActivityConfig config, String summary, boolean activate) {
        ActivityRuntime runtime = rewardLedgerService.inLifecycle(() -> {
            ActivityRuntime fresh = new ActivityRuntime(config);
            runtimes.put(config.activity_id(), fresh);
            rewardLedgerService.applyToRuntime(config.activity_id(), fresh);
            return fresh;
        });
        List<ActivityVersion> versions = versionHistory.computeIfAbsent(config.activity_id(), k -> new ArrayList<>());
        int nextVer;
        synchronized (versions) {
            nextVer = versions.size() + 1;
            versions.add(new ActivityVersion(nextVer, nowIso(), summary, config));
        }
        activeVersions.put(config.activity_id(), nextVer);
        if (activate) {
            this.activeActivityId = config.activity_id();
        }
    }

    public void saveDraft(AiDraftRecord draft) {
        if (draft != null && draft.draftId() != null && !draft.draftId().isBlank()) {
            drafts.put(draft.draftId(), draft);
        }
    }

    public Map<String, Object> confirmDraft(String draftId, boolean activateNow) {
        if (draftId == null || draftId.isBlank()) {
            throw new IllegalArgumentException("draftId 不能为空");
        }
        AiDraftRecord draft = drafts.get(draftId.trim());
        if (draft == null) {
            throw new NoSuchElementException("草稿不存在: " + draftId);
        }
        if (draft.config() == null
                || draft.validation() == null
                || !draft.validation().passed()
                || "blocked".equalsIgnoreCase(draft.status())
                || "clarification_required".equalsIgnoreCase(draft.status())
                || "failed".equalsIgnoreCase(draft.status())) {
            throw new IllegalArgumentException("被拦截、待澄清或校验未通过的草稿不允许确认生效");
        }

        ActivityConfig cfg = draft.config();
        String actId = cfg.activity_id();
        String summary = draft.summary() != null && !draft.summary().isBlank()
                ? draft.summary() : "AI 配置确认发布";

        ActivityRuntime rt;
        int version;
        if (draft.inProgress() && runtimes.containsKey(actId)) {
            rt = runtimes.get(actId);
            rt.applyInProgressUpdate(cfg);
            List<ActivityVersion> versions = versionHistory.computeIfAbsent(actId, k -> new ArrayList<>());
            synchronized (versions) {
                version = versions.size() + 1;
                versions.add(new ActivityVersion(version, nowIso(), summary, cfg));
                activeVersions.put(actId, version);
            }
            if (activateNow) {
                this.activeActivityId = actId;
            }
        } else if (runtimes.containsKey(actId)) {
            rt = rewardLedgerService.inLifecycle(() -> {
                ActivityRuntime fresh = new ActivityRuntime(cfg);
                runtimes.put(actId, fresh);
                rewardLedgerService.applyToRuntime(actId, fresh);
                return fresh;
            });
            List<ActivityVersion> versions = versionHistory.computeIfAbsent(actId, k -> new ArrayList<>());
            synchronized (versions) {
                version = versions.size() + 1;
                versions.add(new ActivityVersion(version, nowIso(), summary, cfg));
                activeVersions.put(actId, version);
            }
            if (activateNow) {
                this.activeActivityId = actId;
            }
        } else {
            registerNewActivity(cfg, summary, activateNow);
            rt = runtimes.get(actId);
            version = activeVersions.getOrDefault(actId, 1);
        }

        Map<String, Object> result = new LinkedHashMap<>(rt.detailView());
        result.put("version", version);
        result.put("isActive", actId.equals(this.activeActivityId));
        return result;
    }

    /**
     * 严格解析并校验 /api/reset 传入的最小格式或完整格式活动配置，失败抛出 IllegalArgumentException。
     */
    @SuppressWarnings("unchecked")
    public ActivityRuntime resetFromRawMap(Map<String, Object> raw) {
        if (raw == null) {
            throw new IllegalArgumentException("配置必须是 JSON 对象");
        }
        Map<String, Object> limitsMap = asMap(raw.get("limits"));
        Object rawDraws = raw.containsKey("per_user_draws") ? raw.get("per_user_draws")
                : (limitsMap != null ? limitsMap.get("per_user_draws") : null);
        Object rawWins = raw.containsKey("per_user_wins") ? raw.get("per_user_wins")
                : (limitsMap != null ? limitsMap.get("per_user_wins") : null);

        int perUserDraws = requireInt(rawDraws, "per_user_draws", 1);
        Integer perUserWins = rawWins == null ? null : requireInt(rawWins, "per_user_wins", 0);
        String resetPeriod = limitsMap != null && limitsMap.get("reset_period") instanceof String rp
                ? rp : "none";

        Object rawTwObj = raw.get("time_window");
        Map<String, Object> twMap = asMap(rawTwObj);
        if (twMap == null) {
            throw new IllegalArgumentException("缺少 time_window");
        }
        String startStr = asNonBlankString(twMap.get("start"), "time_window.start");
        String endStr = asNonBlankString(twMap.get("end"), "time_window.end");
        String tzStr = twMap.get("timezone") instanceof String s ? s : null;
        OffsetDateTime startDt;
        OffsetDateTime endDt;
        try {
            startDt = OffsetDateTime.parse(startStr);
            endDt = OffsetDateTime.parse(endStr);
        } catch (Exception e) {
            throw new IllegalArgumentException("time_window.start / end 必须是带时区偏移的 ISO 8601 时间");
        }
        if (!startDt.isBefore(endDt)) {
            throw new IllegalArgumentException("time_window.start 必须早于 end");
        }

        if (!(raw.get("tiers") instanceof List<?> rawTiers) || rawTiers.isEmpty()) {
            throw new IllegalArgumentException("tiers 必须是非空数组");
        }
        List<TierConfig> tiers = new ArrayList<>();
        Set<String> seenIds = new HashSet<>();
        double probSum = 0.0;
        for (Object item : rawTiers) {
            Map<String, Object> t = asMap(item);
            if (t == null) {
                throw new IllegalArgumentException("tiers 元素必须是对象");
            }
            String prizeId = asNonBlankString(t.get("prize_id"), "tiers[].prize_id");
            if (!seenIds.add(prizeId)) {
                throw new IllegalArgumentException("prize_id 必须唯一: " + prizeId);
            }
            double prob = requireDouble(t.get("probability"), "tiers[].probability");
            int stock = requireInt(t.get("stock_total"), "tiers[].stock_total", 0);
            if (prob < 0.0) {
                throw new IllegalArgumentException("probability 不能为负数");
            }
            probSum += prob;
            tiers.add(new TierConfig(prizeId, prob, stock, null, null, null));
        }
        if (probSum > 1.0 + 1e-9) {
            throw new IllegalArgumentException("各档 probability 之和不能超过 1");
        }

        String activityId = raw.get("activity_id") instanceof String s && !s.isBlank()
                ? s.trim() : "reset_" + System.currentTimeMillis();

        ActivityConfig cfg = new ActivityConfig(
                "o4-reset-1",
                activityId,
                raw.get("source_prompt") instanceof String sp ? sp : null,
                raw.get("gameplay") instanceof String gp ? gp : "quiz",
                raw.get("region") instanceof String rg ? rg : "US",
                List.of("en"),
                "en",
                new TimeWindow(startStr, endStr, tzStr),
                new Limits(perUserDraws, perUserWins, resetPeriod),
                tiers,
                Map.of(),
                List.of(),
                "通过 /api/reset 下发的活动配置",
                new H5Config(
                        "ootd_price_box",
                        "OOTD 穿搭猜价拆礼盒",
                        "选 2 件单品并猜大促折后总价，拆开礼盒赢取虚构优惠",
                        new H5Theme("#FF2D6F", "#1A1A2E", "gradient-dark"),
                        2,
                        catalogService.pickFeaturedItems("大促爆款", 6),
                        catalogService.curateOutfitSets(7)
                )
        );

        return rewardLedgerService.inLifecycle(() -> {
            rewardLedgerService.clearActivity(activityId);
            ActivityRuntime runtime = new ActivityRuntime(cfg);
            runtimes.put(activityId, runtime);
            this.activeActivityId = activityId;
            return runtime;
        });
    }

    public ActivityRuntime getActiveRuntime() {
        return runtimes.get(activeActivityId);
    }

    public Optional<ActivityRuntime> findRuntime(String activityId) {
        if ("active".equalsIgnoreCase(activityId)) {
            return Optional.ofNullable(getActiveRuntime());
        }
        return Optional.ofNullable(runtimes.get(activityId));
    }

    public List<Map<String, Object>> listSummaries() {
        List<Map<String, Object>> list = new ArrayList<>();
        for (ActivityRuntime rt : runtimes.values()) {
            ActivityConfig cfg = rt.getConfig();
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("activity_id", cfg.activity_id());
            item.put("gameplay", cfg.gameplay());
            item.put("region", cfg.region());
            item.put("isActive", cfg.activity_id().equals(activeActivityId));
            item.put("totalRemainingStock", rt.totalRemainingStock());
            item.put("playUrl", "/play.html?gameId=" + cfg.activity_id());
            list.add(item);
        }
        return list;
    }

    public List<ActivityVersion> getVersions(String activityId) {
        Optional<ActivityRuntime> opt = findRuntime(activityId);
        if (opt.isEmpty()) {
            return List.of();
        }
        String resolvedId = opt.get().getConfig().activity_id();
        List<ActivityVersion> versions = versionHistory.getOrDefault(resolvedId, List.of());
        synchronized (versions) {
            return List.copyOf(versions);
        }
    }

    public List<Map<String, Object>> getVersionSummaries(String activityId) {
        Optional<ActivityRuntime> opt = findRuntime(activityId);
        if (opt.isEmpty()) {
            return List.of();
        }
        String resolvedId = opt.get().getConfig().activity_id();
        List<ActivityVersion> versions = versionHistory.getOrDefault(resolvedId, List.of());
        synchronized (versions) {
            Integer currentActive = activeVersions.get(resolvedId);
            List<Map<String, Object>> out = new ArrayList<>(versions.size());
            int fallbackActive = versions.isEmpty() ? -1 : versions.get(versions.size() - 1).version();
            int activeVer = currentActive != null ? currentActive : fallbackActive;
            for (ActivityVersion v : versions) {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("version", v.version());
                row.put("createdAt", v.createdAt());
                row.put("summary", v.summary());
                row.put("isActive", v.version() == activeVer);
                out.add(row);
            }
            return out;
        }
    }

    public Optional<ActivityRuntime> rollback(String activityId, int targetVersion) {
        Optional<ActivityRuntime> opt = findRuntime(activityId);
        if (opt.isEmpty()) {
            return Optional.empty();
        }
        ActivityRuntime rt = opt.get();
        String resolvedId = rt.getConfig().activity_id();
        List<ActivityVersion> versions = versionHistory.get(resolvedId);
        if (versions == null) {
            return Optional.empty();
        }
        synchronized (versions) {
            for (ActivityVersion v : versions) {
                if (v.version() == targetVersion) {
                    rt.applyInProgressUpdate(v.config());
                    activeVersions.put(resolvedId, targetVersion);
                    return Optional.of(rt);
                }
            }
        }
        return Optional.empty();
    }

    public Map<String, Object> exportMinConfig(ActivityConfig cfg) {
        Map<String, Object> min = new LinkedHashMap<>();
        min.put("activity_id", cfg.activity_id());
        min.put("per_user_draws", cfg.limits().per_user_draws());
        min.put("per_user_wins", cfg.limits().per_user_wins());
        Map<String, Object> tw = new LinkedHashMap<>();
        tw.put("start", cfg.time_window().start());
        tw.put("end", cfg.time_window().end());
        min.put("time_window", tw);
        List<Map<String, Object>> tierList = new ArrayList<>();
        for (TierConfig t : cfg.tiers()) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("prize_id", t.prize_id());
            row.put("probability", t.probability());
            row.put("stock_total", t.stock_total());
            tierList.add(row);
        }
        min.put("tiers", tierList);
        return min;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> asMap(Object obj) {
        return obj instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
    }

    private static String asNonBlankString(Object obj, String field) {
        if (!(obj instanceof String s) || s.isBlank()) {
            throw new IllegalArgumentException(field + " 必须是非空字符串");
        }
        return s.trim();
    }

    private static int requireInt(Object obj, String field, int minVal) {
        if (obj instanceof Boolean || !(obj instanceof Number num)) {
            throw new IllegalArgumentException(field + " 必须是整数");
        }
        double d = num.doubleValue();
        if (d != Math.rint(d) || d < minVal || d > Integer.MAX_VALUE) {
            throw new IllegalArgumentException(field + " 必须是 >= " + minVal + " 的整数");
        }
        return num.intValue();
    }

    private static double requireDouble(Object obj, String field) {
        if (obj instanceof Boolean || !(obj instanceof Number num)) {
            throw new IllegalArgumentException(field + " 必须是数字");
        }
        double d = num.doubleValue();
        if (Double.isNaN(d) || Double.isInfinite(d)) {
            throw new IllegalArgumentException(field + " 数值非法");
        }
        return d;
    }

    private static String nowIso() {
        return OffsetDateTime.now(ZoneOffset.ofHours(8)).withNano(0).format(DateTimeFormatter.ISO_OFFSET_DATE_TIME);
    }
}
