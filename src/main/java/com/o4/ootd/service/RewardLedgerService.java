// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.model.CommunityApiException;
import com.o4.ootd.model.CommunityModels.BonusEntry;
import com.o4.ootd.model.CommunityModels.BonusGrant;
import com.o4.ootd.model.CommunityModels.RewardLedgerStore;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Supplier;

/**
 * 加赠次数持久化台账：以 (kind,key,activityId) 幂等防刷，
 * 支持邀请裂变单场 cap 3、首投/集赞一次性发放、活动 reset 全清与启动回灌。
 */
@Service
public class RewardLedgerService {

    private static final Logger log = LoggerFactory.getLogger(RewardLedgerService.class);

    private static final String LEDGER_FILENAME = "bonus-draws.json";
    private static final String KIND_REFERRAL = "REFERRAL";
    private static final String KIND_FIRST_POST = "FIRST_POST";
    private static final String KIND_FIRST_SHARE = "FIRST_SHARE";
    private static final String KIND_TITLE_MILESTONE = "TITLE_MILESTONE";
    private static final int MAX_REFERRAL_GRANTS = 3;

    private final Path rewardsRoot;
    private final Path ledgerFile;
    private final ObjectMapper objectMapper;
    private final ReentrantLock lock = new ReentrantLock();
    private final ReentrantLock lifecycleLock = new ReentrantLock();

    private final Map<String, BonusEntry> entriesByKey = new LinkedHashMap<>();
    private List<BonusGrant> grants = new ArrayList<>();
    private boolean initialized = false;

    @Autowired
    public RewardLedgerService(
            @Value("${o4.runtime.rewards-root:runtime-data/rewards}") String rewardsRootConfig,
            ObjectMapper objectMapper) {
        String rootText = (rewardsRootConfig == null || rewardsRootConfig.isBlank())
                ? "runtime-data/rewards"
                : rewardsRootConfig.trim();
        this.rewardsRoot = Path.of(rootText).toAbsolutePath().normalize();
        this.ledgerFile = this.rewardsRoot.resolve(LEDGER_FILENAME);
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    public void init() {
        lock.lock();
        try {
            ensureInitializedLocked();
        } finally {
            lock.unlock();
        }
    }

    /**
     * 生命周期互斥区：保证台账变更（reset 清理 / 发奖写入）与运行态替换/增发原子执行。
     * 锁序固定为 lifecycleLock → 台账内部 lock，任何路径不得反序获取。
     */
    public <T> T inLifecycle(Supplier<T> action) {
        lifecycleLock.lock();
        try {
            return action.get();
        } finally {
            lifecycleLock.unlock();
        }
    }

    /**
     * 记录一次加赠发放；幂等键 (kind,key,activityId) 已存在、或 REFERRAL 达到单场 3 次上限时返回 false。
     * 持久化失败抛出 500 STORAGE_ERROR，且不污染内存台账。
     */
    public boolean recordGrant(String activityId, String userId, String kind, String key, int delta) {
        if (isBlank(activityId) || isBlank(userId) || isBlank(kind) || isBlank(key) || delta <= 0) {
            return false;
        }
        String normalizedKind = kind.trim().toUpperCase(Locale.ROOT);
        lock.lock();
        try {
            ensureInitializedLocked();
            for (BonusGrant existing : grants) {
                if (normalizedKind.equals(existing.kind())
                        && key.equals(existing.key())
                        && activityId.equals(existing.activityId())) {
                    return false;
                }
            }
            if (KIND_REFERRAL.equals(normalizedKind)) {
                int referralCount = 0;
                for (BonusGrant existing : grants) {
                    if (KIND_REFERRAL.equals(existing.kind())
                            && activityId.equals(existing.activityId())
                            && userId.equals(existing.userId())) {
                        referralCount++;
                    }
                }
                if (referralCount >= MAX_REFERRAL_GRANTS) {
                    return false;
                }
            } else if (KIND_FIRST_POST.equals(normalizedKind)) {
                for (BonusGrant existing : grants) {
                    if (KIND_FIRST_POST.equals(existing.kind())
                            && activityId.equals(existing.activityId())
                            && userId.equals(existing.userId())) {
                        return false;
                    }
                }
            } else if (KIND_FIRST_SHARE.equals(normalizedKind)) {
                for (BonusGrant existing : grants) {
                    if (KIND_FIRST_SHARE.equals(existing.kind())
                            && activityId.equals(existing.activityId())
                            && userId.equals(existing.userId())) {
                        return false;
                    }
                }
            } else if (KIND_TITLE_MILESTONE.equals(normalizedKind)) {
                for (BonusGrant existing : grants) {
                    if (KIND_TITLE_MILESTONE.equals(existing.kind())
                            && activityId.equals(existing.activityId())
                            && userId.equals(existing.userId())) {
                        return false;
                    }
                }
            }

            String now = nowIso();
            List<BonusGrant> nextGrants = new ArrayList<>(grants);
            nextGrants.add(new BonusGrant(normalizedKind, key, activityId, userId, delta, now));

            Map<String, BonusEntry> nextEntries = new LinkedHashMap<>(entriesByKey);
            String entryKey = entryKey(activityId, userId);
            BonusEntry oldEntry = nextEntries.get(entryKey);
            int nextBonus = (oldEntry == null ? 0 : oldEntry.bonus()) + delta;
            nextEntries.put(entryKey, new BonusEntry(activityId, userId, nextBonus, now));

            try {
                persistLocked(new ArrayList<>(nextEntries.values()), nextGrants);
            } catch (IOException e) {
                log.error("持久化奖励台账失败: {}", e.getMessage(), e);
                throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化奖励台账失败");
            }

            entriesByKey.clear();
            entriesByKey.putAll(nextEntries);
            grants = nextGrants;
            return true;
        } finally {
            lock.unlock();
        }
    }

    public int bonusFor(String activityId, String userId) {
        if (activityId == null || userId == null) {
            return 0;
        }
        lock.lock();
        try {
            ensureInitializedLocked();
            BonusEntry entry = entriesByKey.get(entryKey(activityId, userId));
            return entry == null ? 0 : entry.bonus();
        } finally {
            lock.unlock();
        }
    }

    public int totalGrants(String activityId, String userId, String kind) {
        if (isBlank(activityId) || isBlank(userId) || isBlank(kind)) {
            return 0;
        }
        String normalizedKind = kind.trim().toUpperCase(Locale.ROOT);
        lock.lock();
        try {
            ensureInitializedLocked();
            int count = 0;
            for (BonusGrant grant : grants) {
                if (normalizedKind.equals(grant.kind())
                        && activityId.equals(grant.activityId())
                        && userId.equals(grant.userId())) {
                    count++;
                }
            }
            return count;
        } finally {
            lock.unlock();
        }
    }

    /**
     * 将某活动台账中所有用户的加赠次数一次性回灌至新运行态（启动/替换 runtime 时使用）。
     */
    public void applyToRuntime(String activityId, ActivityRuntime runtime) {
        if (activityId == null || runtime == null) {
            return;
        }
        List<BonusEntry> snapshot = new ArrayList<>();
        lock.lock();
        try {
            ensureInitializedLocked();
            for (BonusEntry entry : entriesByKey.values()) {
                if (activityId.equals(entry.activityId()) && entry.bonus() > 0) {
                    snapshot.add(entry);
                }
            }
        } finally {
            lock.unlock();
        }
        for (BonusEntry entry : snapshot) {
            runtime.grantBonusDraws(entry.userId(), entry.bonus());
        }
    }

    /**
     * 清空某活动的全部台账记录（/api/reset 全清语义），持久化失败抛出 500 STORAGE_ERROR。
     */
    public void clearActivity(String activityId) {
        if (isBlank(activityId)) {
            return;
        }
        lock.lock();
        try {
            ensureInitializedLocked();
            Map<String, BonusEntry> nextEntries = new LinkedHashMap<>();
            for (Map.Entry<String, BonusEntry> item : entriesByKey.entrySet()) {
                if (!activityId.equals(item.getValue().activityId())) {
                    nextEntries.put(item.getKey(), item.getValue());
                }
            }
            List<BonusGrant> nextGrants = new ArrayList<>();
            for (BonusGrant grant : grants) {
                if (!activityId.equals(grant.activityId())) {
                    nextGrants.add(grant);
                }
            }
            if (nextEntries.size() == entriesByKey.size() && nextGrants.size() == grants.size()) {
                return;
            }
            try {
                persistLocked(new ArrayList<>(nextEntries.values()), nextGrants);
            } catch (IOException e) {
                log.error("清理活动奖励台账失败 ({}): {}", activityId, e.getMessage(), e);
                throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "清理活动奖励台账失败");
            }
            entriesByKey.clear();
            entriesByKey.putAll(nextEntries);
            grants = nextGrants;
        } finally {
            lock.unlock();
        }
    }

    private void ensureInitializedLocked() {
        if (initialized) {
            return;
        }
        try {
            Files.createDirectories(rewardsRoot);
        } catch (IOException e) {
            log.error("创建奖励台账目录失败: {}", rewardsRoot, e);
        }
        entriesByKey.clear();
        grants = new ArrayList<>();

        if (!Files.isRegularFile(ledgerFile)) {
            persistEmptyQuietlyLocked();
            initialized = true;
            return;
        }

        RewardLedgerStore store = null;
        String failureReason = null;
        try {
            String json = Files.readString(ledgerFile, StandardCharsets.UTF_8);
            if (json == null || json.isBlank()) {
                failureReason = "内容为空白";
            } else {
                store = objectMapper.readValue(json, RewardLedgerStore.class);
                if (store == null) {
                    failureReason = "反序列化结果为 null";
                }
            }
        } catch (Exception e) {
            failureReason = e.getClass().getSimpleName() + ": " + e.getMessage();
        }

        if (store == null) {
            log.warn("检测到 bonus-draws.json 损坏或无效（{}），执行启动自愈", failureReason);
            backupCorruptLedgerLocked();
            persistEmptyQuietlyLocked();
            initialized = true;
            return;
        }

        for (BonusEntry entry : store.entries()) {
            if (entry == null || isBlank(entry.activityId()) || isBlank(entry.userId()) || entry.bonus() <= 0) {
                continue;
            }
            String key = entryKey(entry.activityId(), entry.userId());
            BonusEntry existing = entriesByKey.get(key);
            int mergedBonus = existing == null ? entry.bonus() : existing.bonus() + entry.bonus();
            String updatedAt = entry.updatedAt() == null ? nowIso() : entry.updatedAt();
            entriesByKey.put(key, new BonusEntry(entry.activityId(), entry.userId(), mergedBonus, updatedAt));
        }

        List<BonusGrant> loadedGrants = new ArrayList<>();
        for (BonusGrant grant : store.grants()) {
            if (grant == null
                    || isBlank(grant.kind())
                    || isBlank(grant.key())
                    || isBlank(grant.activityId())
                    || isBlank(grant.userId())
                    || grant.delta() <= 0) {
                continue;
            }
            loadedGrants.add(new BonusGrant(
                    grant.kind().trim().toUpperCase(Locale.ROOT),
                    grant.key(),
                    grant.activityId(),
                    grant.userId(),
                    grant.delta(),
                    grant.createdAt()));
        }
        grants = loadedGrants;
        initialized = true;
    }

    private void persistEmptyQuietlyLocked() {
        try {
            persistLocked(List.of(), List.of());
        } catch (IOException e) {
            log.error("初始化空奖励台账失败: {}", e.getMessage(), e);
        }
    }

    private void persistLocked(List<BonusEntry> entries, List<BonusGrant> grantsSnapshot) throws IOException {
        RewardLedgerStore store = new RewardLedgerStore(entries, grantsSnapshot);
        String json = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(store);
        atomicWriteBytes(ledgerFile, json.getBytes(StandardCharsets.UTF_8));
    }

    private void backupCorruptLedgerLocked() {
        if (!Files.exists(ledgerFile)) {
            return;
        }
        long epochMillis = System.currentTimeMillis();
        Path backup = ledgerFile.resolveSibling(LEDGER_FILENAME + ".corrupt." + epochMillis);
        int suffix = 1;
        while (Files.exists(backup)) {
            backup = ledgerFile.resolveSibling(LEDGER_FILENAME + ".corrupt." + epochMillis + "." + suffix);
            suffix++;
        }
        try {
            try {
                Files.move(ledgerFile, backup, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(ledgerFile, backup, StandardCopyOption.REPLACE_EXISTING);
            }
            log.warn("已备份损坏的 bonus-draws.json 至: {}", backup);
        } catch (IOException e) {
            log.warn("备份损坏的 bonus-draws.json 失败 ({}): {}", backup, e.getMessage());
        }
    }

    private static void atomicWriteBytes(Path target, byte[] bytes) throws IOException {
        Path parent = target.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        Path tmp = target.resolveSibling("." + target.getFileName().toString() + ".tmp." + shortUuid());
        try {
            Files.write(tmp, bytes);
            try {
                Files.move(tmp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
            }
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    private static String entryKey(String activityId, String userId) {
        return activityId + "\u0000" + userId;
    }

    private static String shortUuid() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    private static String nowIso() {
        return OffsetDateTime.now(ZoneOffset.ofHours(8)).withNano(0).format(DateTimeFormatter.ISO_OFFSET_DATE_TIME);
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
