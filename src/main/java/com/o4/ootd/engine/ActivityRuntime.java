// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.engine;

import com.o4.ootd.model.ActivityModels.ActivityConfig;
import com.o4.ootd.model.ActivityModels.TierConfig;

import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 单个活动的线程安全运行态引擎（ENG-03 并发设计核心）。
 * 1. 单用户状态采用分段对象锁 synchronized(userState)，防止连点与多线程并发突破 per_user_draws / per_user_wins；
 * 2. 奖品档位库存使用 AtomicInteger CAS 原子扣减，保证并发下绝对零超发；
 * 3. 库存耗尽不回落其他档，严格遵循官方执行与评分协议 1.1.3 语义。
 */
public class ActivityRuntime {

    public static final class TierSlot {
        public final String prizeId;
        public volatile double probability;
        public volatile int stockTotal;
        public final AtomicInteger issued = new AtomicInteger(0);
        public volatile String prizeName;

        public TierSlot(String prizeId, double probability, int stockTotal, String prizeName) {
            this.prizeId = prizeId;
            this.probability = probability;
            this.stockTotal = stockTotal;
            this.prizeName = prizeName;
        }

        public boolean tryClaimOne() {
            while (true) {
                int current = issued.get();
                if (current >= stockTotal) {
                    return false;
                }
                if (issued.compareAndSet(current, current + 1)) {
                    return true;
                }
            }
        }
    }

    private static final class UserState {
        int drawsUsed = 0;
        int winsUsed = 0;
        long totalDrawsAllTime = 0;
        int bonusDraws = 0;
        String lastPeriodKey = "";
    }

    public record DrawOutcome(
            int httpStatus,
            Map<String, Object> body
    ) {
    }

    private volatile ActivityConfig config;
    private volatile Instant startInstant;
    private volatile Instant endInstant;
    private volatile ZoneId zoneId;
    private volatile int perUserDraws;
    private volatile Integer perUserWins;
    private volatile String resetPeriod;
    private volatile List<TierSlot> tierSlots;
    private volatile Map<String, TierSlot> slotMap;

    private final ConcurrentHashMap<String, UserState> users = new ConcurrentHashMap<>();
    private final AtomicLong totalDraws = new AtomicLong(0);
    private final AtomicInteger uniqueUsers = new AtomicInteger(0);

    public ActivityRuntime(ActivityConfig initialConfig) {
        initFromConfig(initialConfig);
    }

    private void initFromConfig(ActivityConfig cfg) {
        this.config = cfg;
        this.startInstant = OffsetDateTime.parse(cfg.time_window().start()).toInstant();
        this.endInstant = OffsetDateTime.parse(cfg.time_window().end()).toInstant();
        this.zoneId = resolveZone(cfg);
        this.perUserDraws = cfg.limits().per_user_draws();
        this.perUserWins = cfg.limits().per_user_wins();
        this.resetPeriod = cfg.limits().reset_period() == null ? "none" : cfg.limits().reset_period();

        List<TierSlot> slots = new ArrayList<>();
        Map<String, TierSlot> map = new LinkedHashMap<>();
        for (TierConfig t : cfg.tiers()) {
            TierSlot slot = new TierSlot(t.prize_id(), t.probability(), t.stock_total(), resolvePrizeName(t));
            slots.add(slot);
            map.put(t.prize_id(), slot);
        }
        this.tierSlots = List.copyOf(slots);
        this.slotMap = map;
    }

    /**
     * 活动进行中更新配置（OPS-05）：保留已有各档 issued 与用户已参与/中奖记录。
     */
    public synchronized void applyInProgressUpdate(ActivityConfig newConfig) {
        this.config = newConfig;
        this.startInstant = OffsetDateTime.parse(newConfig.time_window().start()).toInstant();
        this.endInstant = OffsetDateTime.parse(newConfig.time_window().end()).toInstant();
        this.zoneId = resolveZone(newConfig);
        this.perUserDraws = newConfig.limits().per_user_draws();
        this.perUserWins = newConfig.limits().per_user_wins();
        this.resetPeriod = newConfig.limits().reset_period() == null ? "none" : newConfig.limits().reset_period();

        List<TierSlot> updatedSlots = new ArrayList<>();
        Map<String, TierSlot> updatedMap = new LinkedHashMap<>();
        for (TierConfig t : newConfig.tiers()) {
            TierSlot existing = this.slotMap.get(t.prize_id());
            if (existing != null) {
                existing.probability = t.probability();
                existing.stockTotal = t.stock_total();
                existing.prizeName = resolvePrizeName(t);
                updatedSlots.add(existing);
                updatedMap.put(t.prize_id(), existing);
            } else {
                TierSlot fresh = new TierSlot(t.prize_id(), t.probability(), t.stock_total(), resolvePrizeName(t));
                updatedSlots.add(fresh);
                updatedMap.put(t.prize_id(), fresh);
            }
        }
        this.tierSlots = List.copyOf(updatedSlots);
        this.slotMap = updatedMap;
    }

    public DrawOutcome draw(String userId) {
        Instant now = Instant.now();
        if (now.isBefore(startInstant) || now.isAfter(endInstant)) {
            Map<String, Object> err = new LinkedHashMap<>();
            err.put("error", "activity_not_open");
            err.put("message", now.isBefore(startInstant) ? "活动尚未开始" : "活动已结束");
            return new DrawOutcome(403, err);
        }

        UserState userState = users.computeIfAbsent(userId, k -> new UserState());
        String periodKey = "daily".equalsIgnoreCase(resetPeriod)
                ? LocalDate.now(zoneId).toString()
                : "ALL";

        String wonPrizeId = null;
        String wonPrizeName = null;
        int remainingChances;

        synchronized (userState) {
            if ("daily".equalsIgnoreCase(resetPeriod) && !periodKey.equals(userState.lastPeriodKey)) {
                userState.drawsUsed = 0;
                userState.lastPeriodKey = periodKey;
            }
            int limitDraws = this.perUserDraws + userState.bonusDraws;
            if (userState.drawsUsed >= limitDraws) {
                Map<String, Object> err = new LinkedHashMap<>();
                err.put("error", "no_chances_left");
                err.put("remaining_chances", 0);
                return new DrawOutcome(429, err);
            }

            boolean isFirstTimeUser = (userState.totalDrawsAllTime == 0);
            userState.drawsUsed++;
            userState.totalDrawsAllTime++;
            remainingChances = limitDraws - userState.drawsUsed;

            Integer winCap = this.perUserWins;
            boolean canWin = (winCap == null || userState.winsUsed < winCap);
            if (canWin) {
                TierSlot picked = pickTierByProbability(this.tierSlots);
                if (picked != null && picked.tryClaimOne()) {
                    userState.winsUsed++;
                    wonPrizeId = picked.prizeId;
                    wonPrizeName = picked.prizeName;
                }
            }

            totalDraws.incrementAndGet();
            if (isFirstTimeUser) {
                uniqueUsers.incrementAndGet();
            }
        }

        Map<String, Object> ok = new LinkedHashMap<>();
        ok.put("prize_id", wonPrizeId);
        ok.put("remaining_chances", remainingChances);
        ok.put("won", wonPrizeId != null);
        ok.put("prize_name", wonPrizeName);
        return new DrawOutcome(200, ok);
    }

    /**
     * 为指定用户追加加赠拆盒次数（邀请裂变、首投、集赞奖励）；仅影响 effectiveLimit，不改动已用次数。
     */
    public void grantBonusDraws(String userId, int delta) {
        if (userId == null || delta <= 0) {
            return;
        }
        UserState userState = users.computeIfAbsent(userId, k -> new UserState());
        synchronized (userState) {
            userState.bonusDraws += delta;
        }
    }

    /**
     * 只读查询当前加赠次数，不消耗次数、不创建用户态。
     */
    public int bonusDrawsFor(String userId) {
        if (userId == null) {
            return 0;
        }
        UserState userState = users.get(userId);
        if (userState == null) {
            return 0;
        }
        synchronized (userState) {
            return userState.bonusDraws;
        }
    }

    /**
     * 只读查询有效已用次数：daily 跨期视为 0 但不写回用户态。
     */
    public int drawsUsedFor(String userId) {
        if (userId == null) {
            return 0;
        }
        UserState userState = users.get(userId);
        if (userState == null) {
            return 0;
        }
        synchronized (userState) {
            return effectiveDrawsUsedLocked(userState);
        }
    }

    /**
     * 只读查询当前剩余次数 = max(0, perUserDraws + bonus - 有效已用)。
     */
    public int remainingChancesFor(String userId) {
        int base = this.perUserDraws;
        if (userId == null) {
            return Math.max(0, base);
        }
        UserState userState = users.get(userId);
        if (userState == null) {
            return Math.max(0, base);
        }
        synchronized (userState) {
            return Math.max(0, base + userState.bonusDraws - effectiveDrawsUsedLocked(userState));
        }
    }

    /**
     * 只读查询有效上限 = perUserDraws + bonusDraws。
     */
    public int effectiveLimitFor(String userId) {
        int base = this.perUserDraws;
        if (userId == null) {
            return base;
        }
        UserState userState = users.get(userId);
        if (userState == null) {
            return base;
        }
        synchronized (userState) {
            return base + userState.bonusDraws;
        }
    }

    private int effectiveDrawsUsedLocked(UserState userState) {
        if ("daily".equalsIgnoreCase(resetPeriod)) {
            String periodKey = LocalDate.now(zoneId).toString();
            if (!periodKey.equals(userState.lastPeriodKey)) {
                return 0;
            }
        }
        return userState.drawsUsed;
    }

    private static TierSlot pickTierByProbability(List<TierSlot> slots) {
        double r = ThreadLocalRandom.current().nextDouble();
        double acc = 0.0;
        for (TierSlot slot : slots) {
            acc += slot.probability;
            if (r < acc) {
                return slot;
            }
        }
        return null;
    }

    public Map<String, Object> stats() {
        List<Map<String, Object>> tierStats = new ArrayList<>();
        for (TierSlot slot : tierSlots) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("prize_id", slot.prizeId);
            item.put("stock_total", slot.stockTotal);
            item.put("issued", slot.issued.get());
            tierStats.add(item);
        }
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("activity_id", config.activity_id());
        res.put("tiers", tierStats);
        res.put("total_draws", totalDraws.get());
        res.put("unique_users", uniqueUsers.get());
        return res;
    }

    public Map<String, Object> detailView() {
        ActivityConfig cfg = this.config;
        Instant now = Instant.now();
        String windowStatus = now.isBefore(startInstant) ? "NOT_STARTED"
                : (now.isAfter(endInstant) ? "ENDED" : "ACTIVE");

        List<Map<String, Object>> tierViews = new ArrayList<>();
        for (TierConfig t : cfg.tiers()) {
            TierSlot slot = slotMap.get(t.prize_id());
            int issued = slot == null ? 0 : slot.issued.get();
            int stockTotal = slot == null ? t.stock_total() : slot.stockTotal;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("prize_id", t.prize_id());
            row.put("probability", t.probability());
            row.put("stock_total", stockTotal);
            row.put("issued", issued);
            row.put("remaining", Math.max(0, stockTotal - issued));
            row.put("reward", t.reward());
            row.put("i18n", t.i18n());
            row.put("display", t.display());
            tierViews.add(row);
        }

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("activity_id", cfg.activity_id());
        res.put("gameplay", cfg.gameplay());
        res.put("region", cfg.region());
        res.put("locales", cfg.locales());
        res.put("default_locale", cfg.default_locale());
        res.put("time_window", cfg.time_window());
        res.put("window_status", windowStatus);
        res.put("limits", cfg.limits());
        res.put("tiers", tierViews);
        res.put("gameplay_rules", cfg.gameplay_rules());
        res.put("assumptions", cfg.assumptions());
        res.put("ruleSummary", cfg.ruleSummary());
        res.put("h5_config", cfg.h5_config());
        return res;
    }

    public ActivityConfig getConfig() {
        return config;
    }

    public long totalRemainingStock() {
        long sum = 0;
        for (TierSlot s : tierSlots) {
            sum += Math.max(0, s.stockTotal - s.issued.get());
        }
        return sum;
    }

    private static ZoneId resolveZone(ActivityConfig cfg) {
        if (cfg.time_window().timezone() != null && !cfg.time_window().timezone().isBlank()) {
            try {
                return ZoneId.of(cfg.time_window().timezone());
            } catch (Exception ignored) {
            }
        }
        try {
            return OffsetDateTime.parse(cfg.time_window().start()).getOffset();
        } catch (Exception ignored) {
            return ZoneOffset.UTC;
        }
    }

    private static String resolvePrizeName(TierConfig t) {
        if (t.i18n() != null && !t.i18n().isEmpty()) {
            for (Map<String, String> langMap : t.i18n().values()) {
                if (langMap != null && langMap.get("name") != null && !langMap.get("name").isBlank()) {
                    return langMap.get("name");
                }
            }
        }
        return t.prize_id();
    }
}
