// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.model.CommunityApiException;
import com.o4.ootd.model.CommunityModels.CreatePostResponse;
import com.o4.ootd.model.CommunityModels.LeaderboardResponse;
import com.o4.ootd.model.CommunityModels.LikeResponse;
import com.o4.ootd.model.CommunityModels.MyCard;
import com.o4.ootd.model.CommunityModels.PlazaMetaStore;
import com.o4.ootd.model.CommunityModels.PlazaPost;
import com.o4.ootd.model.CommunityModels.PlazaPostsResponse;
import com.o4.ootd.model.CommunityModels.PostView;
import com.o4.ootd.model.TryonModels.HiddenSetRule;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 穿搭广场服务：种子投稿、双榜排序（hot / savings）、投稿排行与首投奖励、
 * 幂等点赞与满 3 赞作者奖励、排行榜名片，plaza-meta.json 原子持久化与损坏自愈。
 */
@Service
public class PlazaService {

    private static final Logger log = LoggerFactory.getLogger(PlazaService.class);

    private static final String PLAZA_META_FILENAME = "plaza-meta.json";
    private static final String EMPTY_ITEM_SLOT = "NONE";
    private static final int INITIAL_SEQUENCE = 101;
    private static final Pattern POST_SEQ_PATTERN = Pattern.compile("^P(\\d+)$");
    private static final DateTimeFormatter ISO_OFFSET_FMT = DateTimeFormatter.ISO_OFFSET_DATE_TIME;

    private static final String RANK_TITLE_GOLD = "全站高定穿搭官";
    private static final String RANK_TITLE_ELITE = "潮流风向标";
    private static final String RANK_TITLE_ROOKIE = "新锐造型师";

    private static final BigDecimal MAX_PRICE_USD = new BigDecimal("999999.99");
    private static final BigDecimal SAVINGS_BONUS_S = BigDecimal.valueOf(5);
    private static final BigDecimal SAVINGS_BONUS_A = BigDecimal.valueOf(2);

    private final Path plazaRoot;
    private final Path metaFile;
    private final HiddenSetService hiddenSetService;
    private final RewardLedgerService rewardLedgerService;
    private final ActivityManagerService activityManagerService;
    private final ObjectMapper objectMapper;

    private final ReentrantLock stateLock = new ReentrantLock();
    private final Map<String, PlazaPost> postsById = new LinkedHashMap<>();
    private int nextSequence = INITIAL_SEQUENCE;
    private boolean initialized = false;
    private boolean dirtyAfterFailedRollback = false;

    @Autowired
    public PlazaService(
            @Value("${o4.runtime.plaza-root:runtime-data/plaza}") String plazaRootConfig,
            HiddenSetService hiddenSetService,
            RewardLedgerService rewardLedgerService,
            ActivityManagerService activityManagerService,
            ObjectMapper objectMapper) {
        String rootText = (plazaRootConfig == null || plazaRootConfig.isBlank())
                ? "runtime-data/plaza"
                : plazaRootConfig.trim();
        this.plazaRoot = Path.of(rootText).toAbsolutePath().normalize();
        this.metaFile = this.plazaRoot.resolve(PLAZA_META_FILENAME);
        this.hiddenSetService = hiddenSetService;
        this.rewardLedgerService = rewardLedgerService;
        this.activityManagerService = activityManagerService;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    public void init() {
        stateLock.lock();
        try {
            ensureInitializedLocked();
        } finally {
            stateLock.unlock();
        }
    }

    public PlazaPostsResponse listPosts(String sortRaw, String genderRaw, String userIdRaw) {
        String sort = normalizeSort(sortRaw);
        String gender = normalizeGenderFilter(genderRaw);
        String viewer = normalizeOptionalUserId(userIdRaw);
        stateLock.lock();
        try {
            ensureInitializedLocked();
            List<PlazaPost> filtered = new ArrayList<>();
            for (PlazaPost post : postsById.values()) {
                if ("all".equals(gender) || gender.equals(post.gender())) {
                    filtered.add(post);
                }
            }
            filtered.sort("hot".equals(sort) ? hotComparator() : savingsComparator());
            List<PostView> views = new ArrayList<>(filtered.size());
            for (int i = 0; i < filtered.size(); i++) {
                int rank = i + 1;
                views.add(toPostView(filtered.get(i), rank, rankTitle(rank), viewer));
            }
            return new PlazaPostsResponse(views, views.size(), sort, gender);
        } finally {
            stateLock.unlock();
        }
    }

    public CreatePostResponse createPost(Map<String, Object> body) {
        if (body == null) {
            throw invalidParam("请求体不能为空");
        }
        String userId = requireUserId(body.get("userId"), "userId");
        String nickname = requireNickname(body.get("nickname"));
        String gender = requireGender(body.get("gender"));
        String topId = requireItemId(body.get("topId"), "topId");
        String bottomId = requireItemId(body.get("bottomId"), "bottomId");
        if (EMPTY_ITEM_SLOT.equals(topId) && EMPTY_ITEM_SLOT.equals(bottomId)) {
            throw invalidParam("topId 与 bottomId 不能同时为 NONE");
        }
        String styleTitle = requireLimitedText(body.get("styleTitle"), "styleTitle", 40);
        String comment = requireLimitedText(body.get("comment"), "comment", 120);
        String previewImageUrl = requirePreviewImageUrl(body.get("previewImageUrl"));
        BigDecimal origTotal = requirePrice(body.get("origTotalUsd"), "origTotalUsd");
        BigDecimal promoTotal = requirePrice(body.get("promoTotalUsd"), "promoTotalUsd");
        if (origTotal.compareTo(promoTotal) < 0) {
            throw invalidParam("origTotalUsd 必须大于或等于 promoTotalUsd");
        }
        String guessGrade = normalizeGuessGrade(body.get("guessGrade"));
        String guessTitle = normalizeGuessTitle(body.get("guessTitle"));
        String guessTitleRarity = normalizeGuessTitleRarity(body.get("guessTitleRarity"));
        if (guessTitle == null && guessTitleRarity != null) {
            guessTitleRarity = null;
        }
        // 防伪造：始终以服务端隐藏羁绊规则匹配结果为准，忽略客户端传入的 hiddenSetId
        String hiddenSetId = hiddenSetService.matchRule(gender, topId, bottomId)
                .map(HiddenSetRule::setId)
                .orElse(null);

        ActivityRuntime runtime = null;
        PlazaPost createdPost = null;
        String createdPostId = null;
        int hotRank = 0;
        int total = 0;
        boolean firstPostBonusGranted = false;

        stateLock.lock();
        try {
            ensureInitializedLocked();
            int prevNextSequence = nextSequence;
            int seq = Math.max(INITIAL_SEQUENCE, nextSequence);
            String postId = "P" + seq;
            while (postsById.containsKey(postId)) {
                seq++;
                postId = "P" + seq;
            }
            nextSequence = seq + 1;

            PlazaPost post = new PlazaPost(
                    postId,
                    userId,
                    nickname,
                    gender,
                    topId,
                    bottomId,
                    styleTitle,
                    comment,
                    previewImageUrl,
                    origTotal.doubleValue(),
                    promoTotal.doubleValue(),
                    guessGrade,
                    guessTitle,
                    guessTitleRarity,
                    hiddenSetId,
                    nowIso(),
                    0,
                    List.of()
            );
            postsById.put(postId, post);
            try {
                persistLocked();
            } catch (IOException e) {
                postsById.remove(postId);
                nextSequence = prevNextSequence;
                log.error("持久化广场投稿失败: {}", e.getMessage(), e);
                throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化广场投稿失败");
            }

            runtime = activityManagerService.getActiveRuntime();
            if (runtime != null) {
                String activeActivityId = runtime.getConfig().activity_id();
                ActivityRuntime bonusRuntime = runtime;
                boolean granted;
                try {
                    granted = rewardLedgerService.inLifecycle(() -> {
                        boolean recorded = rewardLedgerService.recordGrant(
                                activeActivityId, userId, "FIRST_POST", userId, 1);
                        if (recorded) {
                            bonusRuntime.grantBonusDraws(userId, 1);
                        }
                        return recorded;
                    });
                } catch (CommunityApiException ex) {
                    postsById.remove(postId);
                    nextSequence = prevNextSequence;
                    try {
                        persistLocked();
                    } catch (IOException ioEx) {
                        dirtyAfterFailedRollback = true;
                        log.error("回滚广场投稿持久化失败: {}", ioEx.getMessage(), ioEx);
                    }
                    throw ex;
                }
                if (granted) {
                    firstPostBonusGranted = true;
                }
            }

            createdPost = post;
            createdPostId = postId;
            List<PlazaPost> hotAll = sortedAllLocked(true);
            hotRank = indexOfPost(hotAll, createdPostId) + 1;
            total = hotAll.size();
        } finally {
            stateLock.unlock();
        }

        PostView postView = toPostView(createdPost, hotRank, rankTitle(hotRank), userId);
        double beatPercent = computeBeatPercent(total, hotRank);
        List<String> badges = firstPostBonusGranted ? List.of("🌟 新锐造型师") : List.of();
        Integer authorRemainingChances = runtime == null ? null : runtime.remainingChancesFor(userId);
        return new CreatePostResponse(
                postView,
                hotRank,
                beatPercent,
                badges,
                firstPostBonusGranted,
                firstPostBonusGranted ? 1 : 0,
                authorRemainingChances
        );
    }

    public LikeResponse likePost(String postId, Map<String, Object> body) {
        if (body == null) {
            throw invalidParam("请求体不能为空");
        }
        String userId = requireUserId(body.get("userId"), "userId");
        String key = postId == null ? "" : postId.trim();

        stateLock.lock();
        try {
            ensureInitializedLocked();
            PlazaPost existing = postsById.get(key);
            if (existing == null) {
                throw new CommunityApiException(HttpStatus.NOT_FOUND, "POST_NOT_FOUND", "投稿不存在: " + postId);
            }
            if (userId.equals(existing.userId())) {
                throw new CommunityApiException(HttpStatus.BAD_REQUEST, "SELF_LIKE", "不能给自己的投稿点赞");
            }

            List<String> likedBy = new ArrayList<>(existing.likedByUserIds());
            boolean removed = likedBy.removeIf(userId::equals);
            boolean liked = !removed;
            if (liked) {
                likedBy.add(userId);
            }
            int before = existing.likes();
            int after = likedBy.size();
            PlazaPost updated = new PlazaPost(
                    existing.postId(),
                    existing.userId(),
                    existing.nickname(),
                    existing.gender(),
                    existing.topId(),
                    existing.bottomId(),
                    existing.styleTitle(),
                    existing.comment(),
                    existing.previewImageUrl(),
                    existing.origTotalUsd(),
                    existing.promoTotalUsd(),
                    existing.guessGrade(),
                    existing.guessTitle(),
                    existing.guessTitleRarity(),
                    existing.hiddenSetId(),
                    existing.createdAt(),
                    after,
                    likedBy
            );
            postsById.put(key, updated);
            try {
                persistLocked();
            } catch (IOException e) {
                postsById.put(key, existing);
                log.error("持久化广场点赞失败: {}", e.getMessage(), e);
                throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化广场点赞失败");
            }

            boolean authorBonusTriggered = false;
            int authorBonusDelta = 0;
            if (liked && before < 3 && after >= 3) {
                ActivityRuntime runtime = activityManagerService.getActiveRuntime();
                if (runtime != null) {
                    String activeActivityId = runtime.getConfig().activity_id();
                    boolean granted;
                    try {
                        granted = rewardLedgerService.inLifecycle(() -> {
                            boolean recorded = rewardLedgerService.recordGrant(
                                    activeActivityId, existing.userId(), "LIKE3", existing.postId(), 1);
                            if (recorded) {
                                runtime.grantBonusDraws(existing.userId(), 1);
                            }
                            return recorded;
                        });
                    } catch (CommunityApiException ex) {
                        postsById.put(key, existing);
                        try {
                            persistLocked();
                        } catch (IOException ioEx) {
                            dirtyAfterFailedRollback = true;
                            log.error("回滚广场点赞持久化失败: {}", ioEx.getMessage(), ioEx);
                        }
                        throw ex;
                    }
                    if (granted) {
                        authorBonusTriggered = true;
                        authorBonusDelta = 1;
                    }
                }
            }

            List<PlazaPost> hotAll = sortedAllLocked(true);
            int rank = indexOfPost(hotAll, existing.postId()) + 1;
            return new LikeResponse(
                    existing.postId(),
                    after,
                    liked,
                    rank,
                    authorBonusTriggered,
                    authorBonusDelta
            );
        } finally {
            stateLock.unlock();
        }
    }

    public LeaderboardResponse leaderboard(String userIdRaw) {
        String viewer = normalizeOptionalUserId(userIdRaw);
        stateLock.lock();
        try {
            ensureInitializedLocked();
            List<PlazaPost> hotSorted = sortedAllLocked(true);
            List<PlazaPost> savingsSorted = sortedAllLocked(false);
            List<PostView> hotTop10 = topViews(hotSorted, viewer, 10);
            List<PostView> savingsTop10 = topViews(savingsSorted, viewer, 10);

            MyCard myCard = null;
            if (viewer != null && !hotSorted.isEmpty()) {
                int bestIndex = -1;
                for (int i = 0; i < hotSorted.size(); i++) {
                    if (viewer.equals(hotSorted.get(i).userId())) {
                        bestIndex = i;
                        break;
                    }
                }
                if (bestIndex >= 0) {
                    int rank = bestIndex + 1;
                    PlazaPost myPost = hotSorted.get(bestIndex);
                    double beatPercent = computeBeatPercent(hotSorted.size(), rank);
                    String title = rankTitle(rank);
                    Integer nextGapLikes = null;
                    if (rank > 3) {
                        int thirdLikes = hotSorted.get(2).likes();
                        nextGapLikes = Math.max(0, thirdLikes - myPost.likes());
                    }
                    myCard = new MyCard(rank, beatPercent, title, nextGapLikes, hotSorted.size());
                }
            }
            return new LeaderboardResponse(hotTop10, savingsTop10, myCard);
        } finally {
            stateLock.unlock();
        }
    }

    private void ensureInitializedLocked() {
        if (initialized) {
            return;
        }
        try {
            Files.createDirectories(plazaRoot);
        } catch (IOException e) {
            log.error("创建广场存储目录失败: {}", plazaRoot, e);
        }
        postsById.clear();
        nextSequence = INITIAL_SEQUENCE;

        if (!Files.isRegularFile(metaFile)) {
            loadSeedsLocked();
            persistQuietlyLocked();
            initialized = true;
            return;
        }

        PlazaMetaStore store = null;
        String failureReason = null;
        try {
            String json = Files.readString(metaFile, StandardCharsets.UTF_8);
            if (json == null || json.isBlank()) {
                failureReason = "内容为空白";
            } else {
                store = objectMapper.readValue(json, PlazaMetaStore.class);
                if (store == null) {
                    failureReason = "反序列化结果为 null";
                }
            }
        } catch (Exception e) {
            failureReason = e.getClass().getSimpleName() + ": " + e.getMessage();
        }

        if (store == null) {
            log.warn("检测到 plaza-meta.json 损坏或无效（{}），执行启动自愈", failureReason);
            backupCorruptMetaLocked();
            loadSeedsLocked();
            persistQuietlyLocked();
            initialized = true;
            return;
        }

        boolean dirty = false;
        int maxParsedSeq = 0;
        for (PlazaPost raw : store.posts()) {
            if (raw == null || isBlank(raw.postId()) || isBlank(raw.userId())) {
                dirty = true;
                continue;
            }
            if (postsById.containsKey(raw.postId())) {
                dirty = true;
                continue;
            }
            LinkedHashSet<String> uniqueLikers = new LinkedHashSet<>();
            for (String liker : raw.likedByUserIds()) {
                if (liker != null && !liker.isBlank()) {
                    uniqueLikers.add(liker);
                }
            }
            List<String> likedList = new ArrayList<>(uniqueLikers);
            int normalizedLikes = likedList.size();
            if (normalizedLikes != raw.likes() || likedList.size() != raw.likedByUserIds().size()) {
                dirty = true;
            }
            String hiddenSetId = isBlank(raw.hiddenSetId()) ? null : raw.hiddenSetId();
            if (hiddenSetId == null && raw.hiddenSetId() != null) {
                dirty = true;
            }
            PlazaPost normalized = new PlazaPost(
                    raw.postId(),
                    raw.userId(),
                    raw.nickname() == null ? "" : raw.nickname(),
                    raw.gender(),
                    raw.topId(),
                    raw.bottomId(),
                    raw.styleTitle() == null ? "" : raw.styleTitle(),
                    raw.comment() == null ? "" : raw.comment(),
                    raw.previewImageUrl() == null ? "" : raw.previewImageUrl(),
                    raw.origTotalUsd(),
                    raw.promoTotalUsd(),
                    raw.guessGrade(),
                    isBlank(raw.guessTitle()) ? null : raw.guessTitle().trim(),
                    isBlank(raw.guessTitleRarity()) ? null : raw.guessTitleRarity().trim().toUpperCase(Locale.ROOT),
                    hiddenSetId,
                    raw.createdAt(),
                    normalizedLikes,
                    likedList
            );
            postsById.put(normalized.postId(), normalized);
            maxParsedSeq = Math.max(maxParsedSeq, parsePostSequence(normalized.postId()));
        }

        if (postsById.isEmpty()) {
            loadSeedsLocked();
            persistQuietlyLocked();
            initialized = true;
            return;
        }

        if (upgradeLegacyPostsLocked()) {
            dirty = true;
        }

        int computedNext = Math.max(INITIAL_SEQUENCE, Math.max(store.nextSequence(), maxParsedSeq + 1));
        if (computedNext != store.nextSequence()) {
            dirty = true;
        }
        nextSequence = computedNext;
        if (dirty) {
            persistQuietlyLocked();
        }
        initialized = true;
    }

    private boolean upgradeLegacyPostsLocked() {
        boolean upgraded = false;
        // 1. 升级旧 P2 占位搭配（C018/M002 / 练习生舞台之星）为真实隐藏变身图与统一标题
        PlazaPost p2 = postsById.get("P2");
        if (p2 != null && "seed_user_2".equals(p2.userId())) {
            boolean isLegacyP2 = "C018".equals(p2.topId())
                    || "M002".equals(p2.bottomId())
                    || (p2.previewImageUrl() != null && p2.previewImageUrl().contains("C018_M002"))
                    || "练习生舞台之星".equals(p2.styleTitle());
            if (isLegacyP2) {
                postsById.put("P2", new PlazaPost(
                        p2.postId(),
                        p2.userId(),
                        p2.nickname(),
                        "male",
                        "T007",
                        "K008",
                        "练习生舞台 · 全能偶像",
                        "烟灰白背带西裤配黑色圆领卫衣触发舞台隐藏羁绊，换上烟灰中分与黑皮乐福鞋气场拉满！",
                        "assets/tryon-male/T007_K008.webp",
                        64.98,
                        49.98,
                        p2.guessGrade() == null || p2.guessGrade().isBlank() ? "A" : p2.guessGrade(),
                        "秘境高定鉴赏家",
                        "SSR",
                        "HS_MALE_STAGE",
                        p2.createdAt(),
                        p2.likes(),
                        p2.likedByUserIds()
                ));
                upgraded = true;
                log.info("已自动升级旧版 P2 种子为最新舞台隐藏变身图与统一套装名");
            }
        }

        // 2. 统一所有带 hiddenSetId 帖子的 styleTitle 为规范 setTitle（如去除「🌟 隐藏限定 ·」前缀及旧后缀）
        for (Map.Entry<String, PlazaPost> entry : new ArrayList<>(postsById.entrySet())) {
            PlazaPost post = entry.getValue();
            if (post == null || isBlank(post.hiddenSetId())) {
                continue;
            }
            String title = post.styleTitle() == null ? "" : post.styleTitle().trim();
            boolean needsTitleNorm = title.startsWith("🌟 隐藏限定")
                    || title.startsWith("✨ 隐藏限定")
                    || "练习生舞台之星".equals(title)
                    || "练习生舞台羁绊 · 全能偶像模式".equals(title)
                    || "雾蓝珍珠羁绊 · 瓷偶茶会模式".equals(title);
            if (!needsTitleNorm) {
                continue;
            }
            String canonicalTitle = resolveCanonicalHiddenTitle(post.gender(), post.hiddenSetId());
            if (!isBlank(canonicalTitle) && !canonicalTitle.equals(title)) {
                postsById.put(entry.getKey(), new PlazaPost(
                        post.postId(),
                        post.userId(),
                        post.nickname(),
                        post.gender(),
                        post.topId(),
                        post.bottomId(),
                        canonicalTitle,
                        post.comment(),
                        post.previewImageUrl(),
                        post.origTotalUsd(),
                        post.promoTotalUsd(),
                        post.guessGrade(),
                        post.guessTitle(),
                        post.guessTitleRarity(),
                        post.hiddenSetId(),
                        post.createdAt(),
                        post.likes(),
                        post.likedByUserIds()
                ));
                upgraded = true;
                log.info("已自动归一隐藏套装帖标题: {} ({} -> {})", post.postId(), title, canonicalTitle);
            }
        }

        // 3. 平滑迁移纯老版合成赞梯度 [12, 9, 7, 5, 4, 2, 0] -> 紧凑演示梯度 [10, 9, 8, 7, 6, 4, 0]
        int[] legacyLikes = {12, 9, 7, 5, 4, 2, 0};
        int[] compactLikes = {10, 9, 8, 7, 6, 4, 0};
        boolean matchesLegacySeedLikes = true;
        for (int i = 0; i < legacyLikes.length; i++) {
            int seq = i + 1;
            PlazaPost seed = postsById.get("P" + seq);
            if (seed == null
                    || !("seed_user_" + seq).equals(seed.userId())
                    || seed.likes() != legacyLikes[i]
                    || !onlySyntheticLikers(seed.likedByUserIds(), seq)) {
                matchesLegacySeedLikes = false;
                break;
            }
        }
        if (matchesLegacySeedLikes) {
            for (int i = 0; i < compactLikes.length; i++) {
                int seq = i + 1;
                PlazaPost seed = postsById.get("P" + seq);
                int targetLikes = compactLikes[i];
                List<String> likers = new ArrayList<>(targetLikes);
                for (int k = 1; k <= targetLikes; k++) {
                    likers.add("seed_liker_" + seq + "_" + k);
                }
                postsById.put("P" + seq, new PlazaPost(
                        seed.postId(),
                        seed.userId(),
                        seed.nickname(),
                        seed.gender(),
                        seed.topId(),
                        seed.bottomId(),
                        seed.styleTitle(),
                        seed.comment(),
                        seed.previewImageUrl(),
                        seed.origTotalUsd(),
                        seed.promoTotalUsd(),
                        seed.guessGrade(),
                        seed.guessTitle(),
                        seed.guessTitleRarity(),
                        seed.hiddenSetId(),
                        seed.createdAt(),
                        targetLikes,
                        likers
                ));
            }
            upgraded = true;
            log.info("已将纯初始合成种子赞数迁移为紧凑冲榜梯度 [10, 9, 8, 7, 6, 4, 0]");
        }

        // 4. 为缺少 guessTitle 的历史帖/种子帖自动回填对应称号与稀有度
        for (Map.Entry<String, PlazaPost> entry : new ArrayList<>(postsById.entrySet())) {
            PlazaPost post = entry.getValue();
            if (post == null || !isBlank(post.guessTitle())) {
                continue;
            }
            String[] defaultTitle = resolveDefaultGuessTitle(post);
            if (defaultTitle != null) {
                postsById.put(entry.getKey(), new PlazaPost(
                        post.postId(),
                        post.userId(),
                        post.nickname(),
                        post.gender(),
                        post.topId(),
                        post.bottomId(),
                        post.styleTitle(),
                        post.comment(),
                        post.previewImageUrl(),
                        post.origTotalUsd(),
                        post.promoTotalUsd(),
                        post.guessGrade(),
                        defaultTitle[0],
                        defaultTitle[1],
                        post.hiddenSetId(),
                        post.createdAt(),
                        post.likes(),
                        post.likedByUserIds()
                ));
                upgraded = true;
            }
        }

        // 5. 平滑迁移旧版隐藏套装预览图（/runtime-assets/tryon/.../HIDDEN_*.webp 或 assets/tryon*/HIDDEN_*.webp）为标准静态矩阵路径
        for (Map.Entry<String, PlazaPost> entry : new ArrayList<>(postsById.entrySet())) {
            PlazaPost post = entry.getValue();
            if (post == null || isBlank(post.previewImageUrl())) {
                continue;
            }
            String migratedPreview = migrateLegacyHiddenPreviewUrl(post);
            if (!isBlank(migratedPreview) && !migratedPreview.equals(post.previewImageUrl())) {
                postsById.put(entry.getKey(), new PlazaPost(
                        post.postId(),
                        post.userId(),
                        post.nickname(),
                        post.gender(),
                        post.topId(),
                        post.bottomId(),
                        post.styleTitle(),
                        post.comment(),
                        migratedPreview,
                        post.origTotalUsd(),
                        post.promoTotalUsd(),
                        post.guessGrade(),
                        post.guessTitle(),
                        post.guessTitleRarity(),
                        post.hiddenSetId(),
                        post.createdAt(),
                        post.likes(),
                        post.likedByUserIds()
                ));
                upgraded = true;
                log.info("已自动迁移隐藏套装预览图路径: {} ({} -> {})",
                        post.postId(), post.previewImageUrl(), migratedPreview);
            }
        }
        return upgraded;
    }

    private static String migrateLegacyHiddenPreviewUrl(PlazaPost post) {
        String raw = post.previewImageUrl();
        if (isBlank(raw)) {
            return null;
        }
        String trimmed = raw.trim();
        int queryIdx = trimmed.indexOf('?');
        String cleanPath = queryIdx >= 0 ? trimmed.substring(0, queryIdx) : trimmed;
        int hashIdx = cleanPath.indexOf('#');
        if (hashIdx >= 0) {
            cleanPath = cleanPath.substring(0, hashIdx);
        }
        boolean isLegacyPrefix = cleanPath.startsWith("/runtime-assets/tryon/")
                || cleanPath.startsWith("assets/tryon/")
                || cleanPath.startsWith("assets/tryon-male/")
                || cleanPath.startsWith("/assets/tryon/")
                || cleanPath.startsWith("/assets/tryon-male/");
        if (!isLegacyPrefix) {
            return null;
        }
        int lastSlash = cleanPath.lastIndexOf('/');
        String filename = lastSlash >= 0 ? cleanPath.substring(lastSlash + 1) : cleanPath;
        if (!filename.toUpperCase(Locale.ROOT).startsWith("HIDDEN_")
                || !filename.toLowerCase(Locale.ROOT).endsWith(".webp")) {
            return null;
        }
        String mapped = switch (filename.toUpperCase(Locale.ROOT)) {
            case "HIDDEN_STAGE.WEBP" -> "assets/tryon-male/T007_K008.webp";
            case "HIDDEN_SUIT.WEBP" -> "assets/tryon-male/T005_K005.webp";
            case "HIDDEN_CAMPUS.WEBP" -> "assets/tryon-male/T002_K007.webp";
            case "HIDDEN_COS.WEBP" -> "assets/tryon/C091_C101.webp";
            case "HIDDEN_HERON.WEBP" -> "assets/tryon/C111_C121.webp";
            case "HIDDEN_LETTER.WEBP" -> "assets/tryon/C112_C122.webp";
            default -> null;
        };
        if (mapped != null) {
            return mapped;
        }
        if (!isBlank(post.topId()) && !isBlank(post.bottomId())
                && !"NONE".equalsIgnoreCase(post.topId().trim())
                && !"NONE".equalsIgnoreCase(post.bottomId().trim())) {
            String dir = "male".equalsIgnoreCase(post.gender()) ? "assets/tryon-male/" : "assets/tryon/";
            return dir + post.topId().trim() + "_" + post.bottomId().trim() + ".webp";
        }
        return null;
    }

    private static String[] resolveDefaultGuessTitle(PlazaPost post) {
        if (post == null) {
            return null;
        }
        String uid = post.userId() == null ? "" : post.userId();
        return switch (uid) {
            case "seed_user_1" -> new String[]{"省钱人形计算器", "SR"};
            case "seed_user_2" -> new String[]{"秘境高定鉴赏家", "SSR"};
            case "seed_user_3" -> new String[]{"天选定价之神", "SSR"};
            case "seed_user_4" -> new String[]{"天选砍价锦鲤", "R"};
            case "seed_user_5" -> new String[]{"秘境高定鉴赏家", "SSR"};
            case "seed_user_6" -> new String[]{"惊喜捡漏发现官", "R"};
            case "seed_user_7" -> new String[]{"气氛组时尚先驱", "R"};
            default -> {
                if (!isBlank(post.hiddenSetId())) {
                    yield new String[]{"秘境高定鉴赏家", "SSR"};
                }
                String grade = post.guessGrade() == null ? "" : post.guessGrade().trim().toUpperCase(Locale.ROOT);
                yield switch (grade) {
                    case "S" -> new String[]{"省钱人形计算器", "SR"};
                    case "A" -> new String[]{"大促金牌买手", "R"};
                    case "B" -> new String[]{"天选砍价锦鲤", "R"};
                    case "C" -> new String[]{"气氛组时尚先驱", "R"};
                    default -> null;
                };
            }
        };
    }

    private String resolveCanonicalHiddenTitle(String gender, String hiddenSetId) {
        for (HiddenSetRule rule : hiddenSetService.listForGender(gender)) {
            if (hiddenSetId.equals(rule.setId()) && !isBlank(rule.setTitle())) {
                return rule.setTitle().trim();
            }
        }
        return switch (hiddenSetId) {
            case "HS_MALE_STAGE" -> "练习生舞台 · 全能偶像";
            case "HS_MALE_SUIT" -> "午夜流金 · 摩登绅士";
            case "HS_MALE_CAMPUS" -> "盛夏晴空 · 青春返场";
            case "HS_FEMALE_COS" -> "雾蓝瓷偶 · 珍珠茶会";
            case "HS_FEMALE_HERON" -> "霜雪白鹭 · 绯樱雅舞";
            case "HS_FEMALE_LETTER" -> "花时来信 · 晴樱漫旅";
            default -> null;
        };
    }

    private static boolean onlySyntheticLikers(List<String> likedByUserIds, int seq) {
        String prefix = "seed_liker_" + seq + "_";
        for (String liker : likedByUserIds) {
            if (liker == null || !liker.startsWith(prefix)) {
                return false;
            }
        }
        return true;
    }

    private void loadSeedsLocked() {
        postsById.clear();
        nextSequence = INITIAL_SEQUENCE;
        putSeedLocked(1, "穿搭小天才", "female", "C008", "C006", "派对吸睛焦点",
                "亮片上衣配墨绿长裙在灯光下特别出片，派对入场直接锁定全场焦点，折后价也很香！",
                "assets/tryon/C008_C006.webp", 52.98, 41.98, "S", "省钱人形计算器", "SR", null, 10, "2026-12-18T10:00:00+08:00");
        putSeedLocked(2, "省钱雷达", "male", "T007", "K008", "练习生舞台 · 全能偶像",
                "烟灰白背带西裤配黑色圆领卫衣触发舞台隐藏羁绊，换上烟灰中分与黑皮乐福鞋气场拉满！",
                "assets/tryon-male/T007_K008.webp", 64.98, 49.98, "A", "秘境高定鉴赏家", "SSR", "HS_MALE_STAGE", 9, "2026-12-18T11:00:00+08:00");
        putSeedLocked(3, "衣橱猎人", "female", "C004", "C002", "都市松弛感千金",
                "墨绿衬衫配酒红阔腿裤通勤约会都能打，松弛又显贵，直省十二美元太值了。",
                "assets/tryon/C004_C002.webp", 58.98, 46.98, "S", "天选定价之神", "SSR", null, 8, "2026-12-18T12:00:00+08:00");
        putSeedLocked(4, "潮流观察员", "male", "C014", "C012", "街头潮酷玩家",
                "藏青卫衣叠工装束脚裤随手一穿就是街头感，折后四十出头，学生党也能轻松入手。",
                "assets/tryon-male/C014_C012.webp", 55.98, 43.98, "B", "天选砍价锦鲤", "R", null, 7, "2026-12-18T13:00:00+08:00");
        putSeedLocked(5, "折扣猎手", "female", "C091", "C101", "雾蓝瓷偶 · 珍珠茶会",
                "雾蓝缎面胸衣叠搭六层蕾丝白纱蓬蓬裙像从欧式茶会画报里走出来，触发隐藏羁绊瞬间拉满氛围感！",
                "assets/tryon/C091_C101.webp", 91.98, 64.98, "A", "秘境高定鉴赏家", "SSR", "HS_FEMALE_COS", 6, "2026-12-18T14:00:00+08:00");
        putSeedLocked(6, "搭配日记", "male", "C013", "C016", "都市质感型男",
                "雾霾蓝衬衫加焦糖牛仔裤干净利落，通勤日常都不出错，质感完全不输专柜款。",
                "assets/tryon-male/C013_C016.webp", 54.98, 42.98, "B", "惊喜捡漏发现官", "R", null, 4, "2026-12-18T15:00:00+08:00");
        putSeedLocked(7, "闪光弹选手", "female", "C004", "C006", "法式优雅缎面",
                "缎面衬衫配百褶长裙温柔又高级，法式氛围感稳稳拿捏，原价入手也觉得值。",
                "assets/tryon/C004_C006.webp", 51.98, 40.98, "C", "气氛组时尚先驱", "R", null, 0, "2026-12-18T16:00:00+08:00");
        nextSequence = INITIAL_SEQUENCE;
    }

    private void putSeedLocked(
            int seq,
            String nickname,
            String gender,
            String topId,
            String bottomId,
            String styleTitle,
            String comment,
            String previewImageUrl,
            double origTotalUsd,
            double promoTotalUsd,
            String guessGrade,
            String guessTitle,
            String guessTitleRarity,
            String hiddenSetId,
            int likes,
            String createdAt) {
        String postId = "P" + seq;
        String userId = "seed_user_" + seq;
        List<String> likers = new ArrayList<>(likes);
        for (int i = 1; i <= likes; i++) {
            likers.add("seed_liker_" + seq + "_" + i);
        }
        PlazaPost post = new PlazaPost(
                postId,
                userId,
                nickname,
                gender,
                topId,
                bottomId,
                styleTitle,
                comment,
                previewImageUrl,
                origTotalUsd,
                promoTotalUsd,
                guessGrade,
                guessTitle,
                guessTitleRarity,
                hiddenSetId,
                createdAt,
                likes,
                likers
        );
        postsById.put(postId, post);
    }

    private List<PlazaPost> sortedAllLocked(boolean hot) {
        List<PlazaPost> list = new ArrayList<>(postsById.values());
        list.sort(hot ? hotComparator() : savingsComparator());
        return list;
    }

    private Comparator<PlazaPost> hotComparator() {
        return (a, b) -> {
            int cmp = Integer.compare(b.likes(), a.likes());
            if (cmp != 0) {
                return cmp;
            }
            cmp = savedAmount(b).compareTo(savedAmount(a));
            if (cmp != 0) {
                return cmp;
            }
            return compareCreatedAtAsc(a.createdAt(), b.createdAt());
        };
    }

    private Comparator<PlazaPost> savingsComparator() {
        return (a, b) -> {
            int cmp = savingsScore(b).compareTo(savingsScore(a));
            if (cmp != 0) {
                return cmp;
            }
            cmp = Integer.compare(b.likes(), a.likes());
            if (cmp != 0) {
                return cmp;
            }
            return compareCreatedAtAsc(a.createdAt(), b.createdAt());
        };
    }

    private List<PostView> topViews(List<PlazaPost> sorted, String viewer, int limit) {
        int count = Math.min(limit, sorted.size());
        List<PostView> views = new ArrayList<>(count);
        for (int i = 0; i < count; i++) {
            int rank = i + 1;
            views.add(toPostView(sorted.get(i), rank, rankTitle(rank), viewer));
        }
        return views;
    }

    private PostView toPostView(PlazaPost post, int rank, String rankTitle, String viewerUserId) {
        boolean likedByMe = viewerUserId != null && post.likedByUserIds().contains(viewerUserId);
        boolean isHiddenSet = post.hiddenSetId() != null;
        return new PostView(
                post.postId(),
                post.userId(),
                post.nickname(),
                post.gender(),
                post.topId(),
                post.bottomId(),
                post.styleTitle(),
                post.comment(),
                post.previewImageUrl(),
                post.origTotalUsd(),
                post.promoTotalUsd(),
                post.guessGrade(),
                post.guessTitle(),
                post.guessTitleRarity(),
                post.hiddenSetId(),
                post.createdAt(),
                post.likes(),
                post.likedByUserIds(),
                savedAmount(post).doubleValue(),
                rank,
                rankTitle,
                likedByMe,
                isHiddenSet
        );
    }

    private int indexOfPost(List<PlazaPost> sorted, String postId) {
        for (int i = 0; i < sorted.size(); i++) {
            if (postId.equals(sorted.get(i).postId())) {
                return i;
            }
        }
        return -1;
    }

    private void persistLocked() throws IOException {
        PlazaMetaStore store = new PlazaMetaStore(Math.max(INITIAL_SEQUENCE, nextSequence), new ArrayList<>(postsById.values()));
        String json = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(store);
        atomicWriteBytes(metaFile, json.getBytes(StandardCharsets.UTF_8));
        // 成功写入即用当前内存态覆盖磁盘，清除此前回滚写盘失败留下的脏标记
        dirtyAfterFailedRollback = false;
    }

    private void persistQuietlyLocked() {
        try {
            persistLocked();
        } catch (IOException e) {
            log.error("写入 plaza-meta.json 失败: {}", e.getMessage(), e);
        }
    }

    private void backupCorruptMetaLocked() {
        if (!Files.exists(metaFile)) {
            return;
        }
        long epochMillis = System.currentTimeMillis();
        Path backup = metaFile.resolveSibling(PLAZA_META_FILENAME + ".corrupt." + epochMillis);
        int suffix = 1;
        while (Files.exists(backup)) {
            backup = metaFile.resolveSibling(PLAZA_META_FILENAME + ".corrupt." + epochMillis + "." + suffix);
            suffix++;
        }
        try {
            try {
                Files.move(metaFile, backup, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(metaFile, backup, StandardCopyOption.REPLACE_EXISTING);
            }
            log.warn("已备份损坏的 plaza-meta.json 至: {}", backup);
        } catch (IOException e) {
            log.warn("备份损坏的 plaza-meta.json 失败 ({}): {}", backup, e.getMessage());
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

    private static String normalizeSort(String raw) {
        if (raw == null) {
            return "hot";
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        if (!"hot".equals(normalized) && !"savings".equals(normalized)) {
            throw invalidParam("sort 仅支持 hot 或 savings");
        }
        return normalized;
    }

    private static String normalizeGenderFilter(String raw) {
        if (raw == null) {
            return "all";
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        if (!"all".equals(normalized) && !"female".equals(normalized) && !"male".equals(normalized)) {
            throw invalidParam("gender 仅支持 all、female 或 male");
        }
        return normalized;
    }

    private static String normalizeOptionalUserId(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static String requireUserId(Object raw, String field) {
        if (!(raw instanceof String value) || containsControlChar(value)) {
            throw invalidParam(field + " 必须是 1–128 个字符的字符串");
        }
        String trimmed = value.trim();
        if (trimmed.isEmpty() || trimmed.length() > 128) {
            throw invalidParam(field + " 必须是 1–128 个字符的字符串");
        }
        return trimmed;
    }

    private static String requireNickname(Object raw) {
        if (!(raw instanceof String value) || containsControlChar(value)) {
            throw invalidParam("nickname 必须是 1–24 个字符且不含控制字符");
        }
        String trimmed = value.trim();
        if (trimmed.isEmpty() || trimmed.length() > 24) {
            throw invalidParam("nickname 必须是 1–24 个字符且不含控制字符");
        }
        return trimmed;
    }

    private static String requireGender(Object raw) {
        if (!(raw instanceof String value) || containsControlChar(value)) {
            throw invalidParam("gender 必须为 female 或 male");
        }
        String normalized = value.trim().toLowerCase(Locale.ROOT);
        if (!"female".equals(normalized) && !"male".equals(normalized)) {
            throw invalidParam("gender 必须为 female 或 male");
        }
        return normalized;
    }

    private static String requireItemId(Object raw, String field) {
        if (!(raw instanceof String value) || containsControlChar(value)) {
            throw invalidParam(field + " 必须是 1–32 个字符的字符串");
        }
        String trimmed = value.trim();
        if (trimmed.isEmpty() || trimmed.length() > 32) {
            throw invalidParam(field + " 必须是 1–32 个字符的字符串");
        }
        return trimmed;
    }

    private static String requireLimitedText(Object raw, String field, int maxLength) {
        if (raw == null) {
            return "";
        }
        if (!(raw instanceof String value) || containsControlChar(value)) {
            throw invalidParam(field + " 必须是不含控制字符的字符串");
        }
        String trimmed = value.trim();
        if (trimmed.length() > maxLength) {
            throw invalidParam(field + " 不能超过 " + maxLength + " 个字符");
        }
        return trimmed;
    }

    private static String requirePreviewImageUrl(Object raw) {
        if (!(raw instanceof String value) || containsControlChar(value)) {
            throw invalidPreview();
        }
        String url = value.trim();
        if (url.isEmpty()
                || url.indexOf('\\') >= 0
                || url.contains("..")
                || url.chars().anyMatch(Character::isWhitespace)) {
            throw invalidPreview();
        }
        boolean prefixOk = url.startsWith("assets/")
                || url.startsWith("/assets/")
                || url.startsWith("/runtime-assets/");
        if (!prefixOk) {
            throw invalidPreview();
        }
        return url;
    }

    private static CommunityApiException invalidPreview() {
        return new CommunityApiException(
                HttpStatus.BAD_REQUEST,
                "INVALID_PREVIEW",
                "previewImageUrl 必须以 assets/、/assets/ 或 /runtime-assets/ 开头");
    }

    private static BigDecimal requirePrice(Object raw, String field) {
        if (raw == null || raw instanceof Boolean || !(raw instanceof Number number)) {
            throw invalidParam(field + " 必须是大于 0 的数字");
        }
        double doubleValue = number.doubleValue();
        if (Double.isNaN(doubleValue) || Double.isInfinite(doubleValue)) {
            throw invalidParam(field + " 必须是合法数字");
        }
        BigDecimal value;
        try {
            value = new BigDecimal(number.toString());
        } catch (NumberFormatException e) {
            value = BigDecimal.valueOf(doubleValue);
        }
        if (value.compareTo(BigDecimal.ZERO) <= 0 || value.compareTo(MAX_PRICE_USD) > 0) {
            throw invalidParam(field + " 必须大于 0 且不超过 999999.99");
        }
        BigDecimal rounded = value.setScale(2, RoundingMode.HALF_UP);
        if (rounded.compareTo(BigDecimal.ZERO) <= 0) {
            throw invalidParam(field + " 必须大于 0");
        }
        return rounded;
    }

    private static String normalizeGuessGrade(Object raw) {
        if (raw == null) {
            return null;
        }
        if (!(raw instanceof String value) || containsControlChar(value)) {
            throw invalidParam("guessGrade 仅支持 S/A/B/C 或 null");
        }
        String normalized = value.trim().toUpperCase(Locale.ROOT);
        if (normalized.isEmpty()) {
            return null;
        }
        if (!"S".equals(normalized) && !"A".equals(normalized)
                && !"B".equals(normalized) && !"C".equals(normalized)) {
            throw invalidParam("guessGrade 仅支持 S/A/B/C 或 null");
        }
        return normalized;
    }

    private static String normalizeGuessTitle(Object raw) {
        if (raw == null) {
            return null;
        }
        if (!(raw instanceof String value) || containsControlChar(value)) {
            throw invalidParam("guessTitle 必须是 1–24 个字符的字符串或 null");
        }
        String trimmed = value.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.length() > 24) {
            throw invalidParam("guessTitle 最多 24 个字符");
        }
        return trimmed;
    }

    private static String normalizeGuessTitleRarity(Object raw) {
        if (raw == null) {
            return null;
        }
        if (!(raw instanceof String value) || containsControlChar(value)) {
            throw invalidParam("guessTitleRarity 仅支持 SSR/SR/R 或 null");
        }
        String normalized = value.trim().toUpperCase(Locale.ROOT);
        if (normalized.isEmpty()) {
            return null;
        }
        if (!"SSR".equals(normalized) && !"SR".equals(normalized) && !"R".equals(normalized)) {
            throw invalidParam("guessTitleRarity 仅支持 SSR/SR/R 或 null");
        }
        return normalized;
    }

    private static CommunityApiException invalidParam(String message) {
        return new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", message);
    }

    private static boolean containsControlChar(String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c < 0x20 || c == 0x7F) {
                return true;
            }
        }
        return false;
    }

    private static BigDecimal savedAmount(PlazaPost post) {
        BigDecimal orig = BigDecimal.valueOf(post.origTotalUsd()).setScale(2, RoundingMode.HALF_UP);
        BigDecimal promo = BigDecimal.valueOf(post.promoTotalUsd()).setScale(2, RoundingMode.HALF_UP);
        return orig.subtract(promo).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal savingsScore(PlazaPost post) {
        BigDecimal score = savedAmount(post);
        String grade = post.guessGrade();
        if ("S".equals(grade)) {
            score = score.add(SAVINGS_BONUS_S);
        } else if ("A".equals(grade)) {
            score = score.add(SAVINGS_BONUS_A);
        }
        return score;
    }

    private static int compareCreatedAtAsc(String left, String right) {
        Instant leftInstant = parseInstant(left);
        Instant rightInstant = parseInstant(right);
        int cmp = leftInstant.compareTo(rightInstant);
        if (cmp != 0) {
            return cmp;
        }
        String leftText = left == null ? "" : left;
        String rightText = right == null ? "" : right;
        return leftText.compareTo(rightText);
    }

    private static Instant parseInstant(String raw) {
        if (raw == null || raw.isBlank()) {
            return Instant.MAX;
        }
        try {
            return OffsetDateTime.parse(raw).toInstant();
        } catch (Exception ignored) {
            try {
                return Instant.parse(raw);
            } catch (Exception ignoredAgain) {
                return Instant.MAX;
            }
        }
    }

    private static double computeBeatPercent(int total, int rank) {
        if (total <= 0) {
            return 0.0;
        }
        return BigDecimal.valueOf(total - rank)
                .multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(total), 1, RoundingMode.HALF_UP)
                .doubleValue();
    }

    private static String rankTitle(int rank) {
        if (rank <= 3) {
            return RANK_TITLE_GOLD;
        }
        if (rank <= 10) {
            return RANK_TITLE_ELITE;
        }
        return RANK_TITLE_ROOKIE;
    }

    private static int parsePostSequence(String postId) {
        Matcher matcher = POST_SEQ_PATTERN.matcher(postId);
        if (!matcher.matches()) {
            return 0;
        }
        try {
            return Integer.parseInt(matcher.group(1));
        } catch (NumberFormatException ignored) {
            return 0;
        }
    }

    private static String nowIso() {
        return OffsetDateTime.now(ZoneOffset.ofHours(8)).withNano(0).format(ISO_OFFSET_FMT);
    }

    private static String shortUuid() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
