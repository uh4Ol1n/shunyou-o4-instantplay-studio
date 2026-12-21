// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd;

import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.model.ActivityModels.ActivityConfig;
import com.o4.ootd.model.ActivityModels.Limits;
import com.o4.ootd.service.ActivityManagerService;
import com.o4.ootd.service.RewardLedgerService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class PlazaReferralBonusTests {

    @TempDir
    static Path tempRoot;

    private static Path currentTryonRoot;
    private static Path currentPlazaRoot;
    private static Path currentRewardsRoot;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws IOException {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        currentTryonRoot = tempRoot.resolve("tryon-bonus-" + suffix);
        currentPlazaRoot = tempRoot.resolve("plaza-bonus-" + suffix);
        currentRewardsRoot = tempRoot.resolve("rewards-bonus-" + suffix);
        Files.createDirectories(currentTryonRoot);
        Files.createDirectories(currentPlazaRoot);
        Files.createDirectories(currentRewardsRoot);
        registry.add("tryon.storage.root", () -> currentTryonRoot.toString());
        registry.add("o4.runtime.plaza-root", () -> currentPlazaRoot.toString());
        registry.add("o4.runtime.rewards-root", () -> currentRewardsRoot.toString());
    }

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ActivityManagerService activityManagerService;

    @Autowired
    private RewardLedgerService rewardLedgerService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build();
    }

    @Test
    void seedPostsHotSavingsRankTitlesGenderFilterLeaderboardAndLikedByMe() throws Exception {
        // 1. Default listing: hot, all genders, 7 seeds
        JsonNode hot = getJson("/api/plaza/posts");
        assertEquals("hot", hot.path("sort").asString());
        assertEquals("all", hot.path("gender").asString());
        assertEquals(7, hot.path("total").asInt());
        JsonNode hotPosts = hot.path("posts");
        assertEquals(7, hotPosts.size());

        String[] expectedUsers = {"seed_user_1", "seed_user_2", "seed_user_3", "seed_user_4",
                "seed_user_5", "seed_user_6", "seed_user_7"};
        String[] expectedNicknames = {"穿搭小天才", "省钱雷达", "衣橱猎人", "潮流观察员",
                "折扣猎手", "搭配日记", "闪光弹选手"};
        for (int i = 0; i < 7; i++) {
            JsonNode post = hotPosts.get(i);
            assertEquals("P" + (i + 1), post.path("postId").asString());
            assertEquals(expectedUsers[i], post.path("userId").asString());
            assertEquals(expectedNicknames[i], post.path("nickname").asString());
            assertEquals(i + 1, post.path("rank").asInt());
            assertEquals(i < 3 ? "全站高定穿搭官" : "潮流风向标", post.path("rankTitle").asString());
            assertEquals(post.path("likes").asInt(), post.path("likedByUserIds").size());
            assertTrue(post.path("comment").asString().length() <= 120);
            assertFalse(post.path("likedByMe").asBoolean());
        }

        JsonNode first = hotPosts.get(0);
        assertEquals("female", first.path("gender").asString());
        assertEquals("C008", first.path("topId").asString());
        assertEquals("C006", first.path("bottomId").asString());
        assertEquals("派对吸睛焦点", first.path("styleTitle").asString());
        assertEquals("assets/tryon/C008_C006.webp", first.path("previewImageUrl").asString());
        assertEquals("S", first.path("guessGrade").asString());
        assertEquals(52.98, first.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(41.98, first.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(11.0, first.path("savedUsd").asDouble(), 0.0001);
        assertEquals(12, first.path("likes").asInt());
        assertTrue(first.path("hiddenSetId").isNull());
        assertFalse(first.path("isHiddenSet").asBoolean());

        JsonNode second = hotPosts.get(1);
        assertEquals("HS_MALE_STAGE", second.path("hiddenSetId").asString());
        assertTrue(second.path("isHiddenSet").asBoolean());
        assertEquals(15.0, second.path("savedUsd").asDouble(), 0.0001);
        assertEquals("assets/tryon-male/HIDDEN_STAGE.webp", second.path("previewImageUrl").asString());

        JsonNode fifth = hotPosts.get(4);
        assertEquals("HS_FEMALE_COS", fifth.path("hiddenSetId").asString());
        assertTrue(fifth.path("isHiddenSet").asBoolean());

        // 2. Savings sorting: savedUsd + (S?5:A?2:0) desc -> likes desc -> createdAt asc
        // P5 saved=27+2(A)=29, P2 saved=15+2(A)=17 (likes=9) > P3 saved=12+5(S)=17 (likes=7) > P1 saved=11+5(S)=16
        JsonNode savings = getJson("/api/plaza/posts", "sort", "savings");
        assertEquals("savings", savings.path("sort").asString());
        assertEquals(7, savings.path("total").asInt());
        String[] expectedSavingsOrder = {"P5", "P2", "P3", "P1", "P4", "P6", "P7"};
        for (int i = 0; i < expectedSavingsOrder.length; i++) {
            JsonNode post = savings.path("posts").get(i);
            assertEquals(expectedSavingsOrder[i], post.path("postId").asString());
            assertEquals(i + 1, post.path("rank").asInt());
            assertEquals(i < 3 ? "全站高定穿搭官" : "潮流风向标", post.path("rankTitle").asString());
        }
        assertEquals(0, savings.path("posts").get(6).path("likes").asInt());
        assertEquals("C", savings.path("posts").get(6).path("guessGrade").asString());

        // 3. Leaderboard top10 + myCard
        JsonNode leaderboard = getJson("/api/plaza/leaderboard", "userId", "seed_user_4");
        assertEquals(7, leaderboard.path("hotTop10").size());
        assertEquals(7, leaderboard.path("savingsTop10").size());
        assertEquals("P1", leaderboard.path("hotTop10").get(0).path("postId").asString());
        assertEquals("P5", leaderboard.path("savingsTop10").get(0).path("postId").asString());
        JsonNode myCard = leaderboard.path("myCard");
        assertEquals(4, myCard.path("rank").asInt());
        assertEquals(42.9, myCard.path("beatPercent").asDouble(), 0.0001);
        assertEquals("潮流风向标", myCard.path("title").asString());
        assertEquals(2, myCard.path("nextGapLikes").asInt());
        assertEquals(7, myCard.path("totalPosts").asInt());

        JsonNode topCard = getJson("/api/plaza/leaderboard", "userId", "seed_user_1").path("myCard");
        assertEquals(1, topCard.path("rank").asInt());
        assertEquals(85.7, topCard.path("beatPercent").asDouble(), 0.0001);
        assertEquals("全站高定穿搭官", topCard.path("title").asString());
        assertTrue(topCard.path("nextGapLikes").isNull());

        JsonNode nobodyLeaderboard = getJson("/api/plaza/leaderboard", "userId", "nobody_here");
        assertTrue(nobodyLeaderboard.path("myCard").isNull());

        // 4. Gender filter
        JsonNode female = getJson("/api/plaza/posts", "sort", "hot", "gender", "female");
        assertEquals("female", female.path("gender").asString());
        assertEquals(4, female.path("total").asInt());
        String[] expectedFemale = {"P1", "P3", "P5", "P7"};
        for (int i = 0; i < expectedFemale.length; i++) {
            assertEquals(expectedFemale[i], female.path("posts").get(i).path("postId").asString());
            assertEquals(i + 1, female.path("posts").get(i).path("rank").asInt());
            assertEquals(i < 3 ? "全站高定穿搭官" : "潮流风向标",
                    female.path("posts").get(i).path("rankTitle").asString());
        }

        JsonNode maleSavings = getJson("/api/plaza/posts", "sort", "savings", "gender", "male");
        assertEquals(3, maleSavings.path("total").asInt());
        String[] expectedMaleSavings = {"P2", "P4", "P6"};
        for (int i = 0; i < expectedMaleSavings.length; i++) {
            assertEquals(expectedMaleSavings[i], maleSavings.path("posts").get(i).path("postId").asString());
            assertEquals(i + 1, maleSavings.path("posts").get(i).path("rank").asInt());
            assertEquals("全站高定穿搭官", maleSavings.path("posts").get(i).path("rankTitle").asString());
        }

        // 5. Invalid sort / gender -> 400 INVALID_PARAM
        mockMvc.perform(get("/api/plaza/posts").param("sort", "weird"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"))
                .andExpect(jsonPath("$.message").isString());
        mockMvc.perform(get("/api/plaza/posts").param("gender", "other"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
        mockMvc.perform(get("/api/plaza/posts").param("sort", ""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));

        // 6. likedByMe tracks viewer in likedByUserIds (seed synthetic likers + real toggle)
        JsonNode seededLikerView = getJson("/api/plaza/posts", "userId", "seed_liker_2_1");
        assertTrue(findPost(seededLikerView.path("posts"), "P2").path("likedByMe").asBoolean());
        assertFalse(findPost(seededLikerView.path("posts"), "P1").path("likedByMe").asBoolean());

        JsonNode likeRes = postPayload("/api/plaza/posts/P2/like", Map.of("userId", "viewer_1"));
        assertTrue(likeRes.path("liked").asBoolean());
        assertEquals(10, likeRes.path("likes").asInt());
        assertFalse(likeRes.path("authorBonusTriggered").asBoolean());

        JsonNode viewerPosts = getJson("/api/plaza/posts", "userId", "viewer_1");
        assertTrue(findPost(viewerPosts.path("posts"), "P2").path("likedByMe").asBoolean());
        assertFalse(findPost(viewerPosts.path("posts"), "P1").path("likedByMe").asBoolean());

        // 7. rankTitle rookie tier (>10) requires 11+ posts; create 4 low-savings posts
        for (int i = 0; i < 4; i++) {
            Map<String, Object> payload = buildPostBody(
                    "layer_user", "分层测试" + i, "female", "C004", "C002",
                    "低省搭配" + i, "用于验证新锐造型师分层", "assets/tryon/C004_C002.webp",
                    11.0, 10.0, "C", null);
            JsonNode created = postPayload("/api/plaza/posts", payload);
            assertEquals("P" + (101 + i), created.path("post").path("postId").asString());
        }
        JsonNode hotEleven = getJson("/api/plaza/posts");
        assertEquals(11, hotEleven.path("total").asInt());
        JsonNode last = hotEleven.path("posts").get(10);
        assertEquals(11, last.path("rank").asInt());
        assertEquals("新锐造型师", last.path("rankTitle").asString());
        assertEquals(10, hotEleven.path("posts").get(9).path("rank").asInt());
        assertEquals("潮流风向标", hotEleven.path("posts").get(9).path("rankTitle").asString());
    }

    @Test
    void createPostRankBeatPercentFirstPostBonusHiddenSetAntiForgeryAndValidation() throws Exception {
        JsonNode before = getJson("/api/rewards/chances", "userId", "creator_1");
        assertEquals("creator_1", before.path("userId").asString());
        assertEquals("demo_ootd_blackfriday_2026", before.path("activityId").asString());
        assertEquals(3, before.path("perUserDraws").asInt());
        assertEquals(0, before.path("bonusDraws").asInt());
        assertEquals(3, before.path("effectiveLimit").asInt());
        assertEquals(0, before.path("drawsUsed").asInt());
        assertEquals(3, before.path("remainingChances").asInt());

        // First post: orig 100 -> promo 80, saved 20 beats seed P7 (saved 11, likes 0) -> rank 7/8
        Map<String, Object> firstPayload = buildPostBody(
                "creator_1", "测试造型师", "female", "C004", "C002",
                "通勤显贵套装", "墨绿配酒红很提气色，通勤也能穿出高级感。",
                "assets/tryon/C004_C002.webp", 100.0, 80.0, "S", "HS_FORGED");
        JsonNode created = postPayload("/api/plaza/posts", firstPayload);
        JsonNode post = created.path("post");
        assertEquals("P101", post.path("postId").asString());
        assertEquals(7, post.path("rank").asInt());
        assertEquals(7, created.path("rank").asInt());
        assertEquals(12.5, created.path("beatPercent").asDouble(), 0.0001);
        assertTrue(created.path("firstPostBonusGranted").asBoolean());
        assertEquals(1, created.path("bonusDelta").asInt());
        assertEquals(1, created.path("badges").size());
        assertEquals("🌟 新锐造型师", created.path("badges").get(0).asString());
        assertEquals(4, created.path("authorRemainingChances").asInt());
        assertEquals(20.0, post.path("savedUsd").asDouble(), 0.0001);
        assertEquals(0, post.path("likes").asInt());
        assertFalse(post.path("likedByMe").asBoolean());
        assertTrue(post.path("hiddenSetId").isNull());
        assertFalse(post.path("isHiddenSet").asBoolean());

        // Chances now include +1 bonus
        JsonNode after = getJson("/api/rewards/chances", "userId", "creator_1");
        assertEquals(3, after.path("perUserDraws").asInt());
        assertEquals(1, after.path("bonusDraws").asInt());
        assertEquals(4, after.path("effectiveLimit").asInt());
        assertEquals(0, after.path("drawsUsed").asInt());
        assertEquals(4, after.path("remainingChances").asInt());

        // Draw reflects effectiveLimit (4): after 1 draw remaining = 3
        JsonNode draw = postRaw("/api/draw", "{\"user_id\":\"creator_1\"}");
        assertEquals(3, draw.path("remaining_chances").asInt());

        // Second post by same user: no additional FIRST_POST grant
        Map<String, Object> secondPayload = buildPostBody(
                "creator_1", "测试造型师", "female", "C008", "C006",
                "派对第二套", "第二次投稿不再重复发放首投奖励。",
                "assets/tryon/C008_C006.webp", 90.0, 70.0, "A", null);
        JsonNode secondCreated = postPayload("/api/plaza/posts", secondPayload);
        assertEquals("P102", secondCreated.path("post").path("postId").asString());
        assertEquals(8, secondCreated.path("rank").asInt());
        assertEquals(8, secondCreated.path("post").path("rank").asInt());
        assertEquals(11.1, secondCreated.path("beatPercent").asDouble(), 0.0001);
        assertFalse(secondCreated.path("firstPostBonusGranted").asBoolean());
        assertEquals(0, secondCreated.path("bonusDelta").asInt());
        assertEquals(0, secondCreated.path("badges").size());
        assertEquals(3, secondCreated.path("authorRemainingChances").asInt());

        JsonNode afterSecond = getJson("/api/rewards/chances", "userId", "creator_1");
        assertEquals(1, afterSecond.path("bonusDraws").asInt());
        assertEquals(4, afterSecond.path("effectiveLimit").asInt());
        assertEquals(1, afterSecond.path("drawsUsed").asInt());
        assertEquals(3, afterSecond.path("remainingChances").asInt());

        // Hidden set anti-forgery: server recomputes from HiddenSetService.matchRule
        Map<String, Object> hiddenPayload = buildPostBody(
                "creator_2", "舞台测试员", "male", "T007", "K008",
                "隐藏舞台之星", "服务端校验隐藏羁绊，伪造 ID 将被忽略。",
                "assets/tryon-male/HIDDEN_STAGE.webp", 64.98, 49.98, "A", "HS_FAKE_FORGED");
        JsonNode hiddenCreated = postPayload("/api/plaza/posts", hiddenPayload);
        assertEquals("HS_MALE_STAGE", hiddenCreated.path("post").path("hiddenSetId").asString());
        assertTrue(hiddenCreated.path("post").path("isHiddenSet").asBoolean());

        // Validation errors -> flat 400
        Map<String, Object> badPreview = buildPostBody(
                "creator_3", "预览测试", "female", "C004", "C002",
                "坏预览", "外链图片不应通过校验。", "https://evil.example/x.webp",
                50.0, 40.0, "B", null);
        expectPostError("/api/plaza/posts", badPreview, 400, "INVALID_PREVIEW");

        Map<String, Object> traversalPreview = buildPostBody(
                "creator_3", "预览测试", "female", "C004", "C002",
                "坏预览2", "路径穿越不应通过校验。", "assets/../secret.webp",
                50.0, 40.0, "B", null);
        expectPostError("/api/plaza/posts", traversalPreview, 400, "INVALID_PREVIEW");

        Map<String, Object> badPrice = buildPostBody(
                "creator_3", "价格测试", "female", "C004", "C002",
                "价格倒挂", "原价低于折后价。", "assets/tryon/C004_C002.webp",
                50.0, 60.0, "B", null);
        expectPostError("/api/plaza/posts", badPrice, 400, "INVALID_PARAM");

        Map<String, Object> badGrade = buildPostBody(
                "creator_3", "等级测试", "female", "C004", "C002",
                "非法等级", "猜价等级只能是 S/A/B/C。", "assets/tryon/C004_C002.webp",
                50.0, 40.0, "X", null);
        expectPostError("/api/plaza/posts", badGrade, 400, "INVALID_PARAM");

        Map<String, Object> badNickname = buildPostBody(
                "creator_3", "坏\n昵称", "female", "C004", "C002",
                "昵称测试", "昵称不能包含控制字符。", "assets/tryon/C004_C002.webp",
                50.0, 40.0, "B", null);
        expectPostError("/api/plaza/posts", badNickname, 400, "INVALID_PARAM");

        Map<String, Object> badGender = buildPostBody(
                "creator_3", "性别测试", "other", "C004", "C002",
                "性别非法", "gender 只能是 female/male。", "assets/tryon/C004_C002.webp",
                50.0, 40.0, "B", null);
        expectPostError("/api/plaza/posts", badGender, 400, "INVALID_PARAM");

        Map<String, Object> missingUser = buildPostBody(
                "", "缺用户", "female", "C004", "C002",
                "缺 userId", "userId 不能为空。", "assets/tryon/C004_C002.webp",
                50.0, 40.0, "B", null);
        expectPostError("/api/plaza/posts", missingUser, 400, "INVALID_PARAM");

        Map<String, Object> tooLongTitle = buildPostBody(
                "creator_3", "标题测试", "female", "C004", "C002",
                "超".repeat(41), "标题超过 40 字。", "assets/tryon/C004_C002.webp",
                50.0, 40.0, "B", null);
        expectPostError("/api/plaza/posts", tooLongTitle, 400, "INVALID_PARAM");

        Map<String, Object> tooLongComment = buildPostBody(
                "creator_3", "评语测试", "female", "C004", "C002",
                "评语超长", "评".repeat(121), "assets/tryon/C004_C002.webp",
                50.0, 40.0, "B", null);
        expectPostError("/api/plaza/posts", tooLongComment, 400, "INVALID_PARAM");

        // Persistence files written to temp roots
        Path metaFile = currentPlazaRoot.resolve("plaza-meta.json");
        assertTrue(Files.isRegularFile(metaFile));
        String metaJson = Files.readString(metaFile, StandardCharsets.UTF_8);
        assertTrue(metaJson.contains("\"P101\""));
        assertTrue(metaJson.contains("\"P102\""));
        assertTrue(metaJson.contains("HS_MALE_STAGE"));
        assertTrue(metaJson.contains("\"nextSequence\""));

        Path ledgerFile = currentRewardsRoot.resolve("bonus-draws.json");
        assertTrue(Files.isRegularFile(ledgerFile));
        String ledgerJson = Files.readString(ledgerFile, StandardCharsets.UTF_8);
        assertTrue(ledgerJson.contains("FIRST_POST"));
        assertTrue(ledgerJson.contains("creator_1"));
    }

    @Test
    void likeToggleThresholdBonusOnceSelfLikeNotFoundAndNoRevoke() throws Exception {
        // Seed P7: author seed_user_7, likes 0
        JsonNode before = getJson("/api/rewards/chances", "userId", "seed_user_7");
        assertEquals(0, before.path("bonusDraws").asInt());
        assertEquals(3, before.path("remainingChances").asInt());

        // Toggle on then off then on
        JsonNode like1 = postPayload("/api/plaza/posts/P7/like", Map.of("userId", "user_a"));
        assertEquals("P7", like1.path("postId").asString());
        assertTrue(like1.path("liked").asBoolean());
        assertEquals(1, like1.path("likes").asInt());
        assertEquals(7, like1.path("rank").asInt());
        assertFalse(like1.path("authorBonusTriggered").asBoolean());
        assertEquals(0, like1.path("authorBonusDelta").asInt());

        JsonNode unlike1 = postPayload("/api/plaza/posts/P7/like", Map.of("userId", "user_a"));
        assertFalse(unlike1.path("liked").asBoolean());
        assertEquals(0, unlike1.path("likes").asInt());
        assertFalse(unlike1.path("authorBonusTriggered").asBoolean());

        JsonNode likeAgain = postPayload("/api/plaza/posts/P7/like", Map.of("userId", "user_a"));
        assertTrue(likeAgain.path("liked").asBoolean());
        assertEquals(1, likeAgain.path("likes").asInt());

        JsonNode likeB = postPayload("/api/plaza/posts/P7/like", Map.of("userId", "user_b"));
        assertEquals(2, likeB.path("likes").asInt());
        assertFalse(likeB.path("authorBonusTriggered").asBoolean());

        // 3rd like crosses threshold -> author +1 once
        JsonNode likeC = postPayload("/api/plaza/posts/P7/like", Map.of("userId", "user_c"));
        assertEquals(3, likeC.path("likes").asInt());
        assertEquals(6, likeC.path("rank").asInt());
        assertTrue(likeC.path("authorBonusTriggered").asBoolean());
        assertEquals(1, likeC.path("authorBonusDelta").asInt());

        JsonNode afterTrigger = getJson("/api/rewards/chances", "userId", "seed_user_7");
        assertEquals(1, afterTrigger.path("bonusDraws").asInt());
        assertEquals(4, afterTrigger.path("effectiveLimit").asInt());
        assertEquals(4, afterTrigger.path("remainingChances").asInt());

        // 4th like: no second grant; likes=4 ties seed P5 (likes 4) but saved 11 < 27 -> rank 6
        JsonNode likeD = postPayload("/api/plaza/posts/P7/like", Map.of("userId", "user_d"));
        assertEquals(4, likeD.path("likes").asInt());
        assertEquals(6, likeD.path("rank").asInt());
        assertFalse(likeD.path("authorBonusTriggered").asBoolean());
        assertEquals(0, likeD.path("authorBonusDelta").asInt());

        JsonNode afterFourth = getJson("/api/rewards/chances", "userId", "seed_user_7");
        assertEquals(1, afterFourth.path("bonusDraws").asInt());
        assertEquals(4, afterFourth.path("remainingChances").asInt());

        // Unlike does not revoke granted bonus
        JsonNode unlikeB = postPayload("/api/plaza/posts/P7/like", Map.of("userId", "user_b"));
        assertFalse(unlikeB.path("liked").asBoolean());
        assertEquals(3, unlikeB.path("likes").asInt());
        assertEquals(6, unlikeB.path("rank").asInt());
        assertFalse(unlikeB.path("authorBonusTriggered").asBoolean());
        assertEquals(0, unlikeB.path("authorBonusDelta").asInt());

        JsonNode afterUnlike = getJson("/api/rewards/chances", "userId", "seed_user_7");
        assertEquals(1, afterUnlike.path("bonusDraws").asInt());
        assertEquals(4, afterUnlike.path("remainingChances").asInt());

        // Self like -> 400 SELF_LIKE
        expectPostError("/api/plaza/posts/P7/like", Map.of("userId", "seed_user_7"), 400, "SELF_LIKE");
        // Missing post -> 404 POST_NOT_FOUND
        expectPostError("/api/plaza/posts/P999/like", Map.of("userId", "user_a"), 404, "POST_NOT_FOUND");
        // Missing userId -> 400 INVALID_PARAM
        expectPostError("/api/plaza/posts/P7/like", new LinkedHashMap<>(), 400, "INVALID_PARAM");

        String ledgerJson = Files.readString(currentRewardsRoot.resolve("bonus-draws.json"), StandardCharsets.UTF_8);
        assertTrue(ledgerJson.contains("LIKE3"));
        assertTrue(ledgerJson.contains("seed_user_7"));
    }

    @Test
    void referralClaimNewPairIdempotentCapSelfReferralAndDrawIntegration() throws Exception {
        String activityId = getJson("/api/rewards/chances", "userId", "ref_inviter").path("activityId").asString();
        assertEquals("demo_ootd_blackfriday_2026", activityId);

        JsonNode first = postPayload("/api/referral/claim", referralBody("ref_inviter", "ref_visitor_1"));
        assertTrue(first.path("granted").asBoolean());
        assertTrue(first.path("reason").isNull());
        assertEquals(1, first.path("inviterBonusTotal").asInt());
        assertEquals(4, first.path("inviterRemainingChances").asInt());

        JsonNode dup = postPayload("/api/referral/claim", referralBody("ref_inviter", "ref_visitor_1"));
        assertFalse(dup.path("granted").asBoolean());
        assertEquals("already_claimed", dup.path("reason").asString());
        assertEquals(1, dup.path("inviterBonusTotal").asInt());
        assertEquals(4, dup.path("inviterRemainingChances").asInt());

        JsonNode second = postPayload("/api/referral/claim", referralBody("ref_inviter", "ref_visitor_2"));
        assertTrue(second.path("granted").asBoolean());
        assertTrue(second.path("reason").isNull());
        assertEquals(2, second.path("inviterBonusTotal").asInt());
        assertEquals(5, second.path("inviterRemainingChances").asInt());

        JsonNode third = postPayload("/api/referral/claim", referralBody("ref_inviter", "ref_visitor_3"));
        assertTrue(third.path("granted").asBoolean());
        assertEquals(3, third.path("inviterBonusTotal").asInt());
        assertEquals(6, third.path("inviterRemainingChances").asInt());

        JsonNode capped = postPayload("/api/referral/claim", referralBody("ref_inviter", "ref_visitor_4"));
        assertFalse(capped.path("granted").asBoolean());
        assertEquals("cap_reached", capped.path("reason").asString());
        assertEquals(3, capped.path("inviterBonusTotal").asInt());
        assertEquals(6, capped.path("inviterRemainingChances").asInt());

        assertEquals(3, rewardLedgerService.totalGrants(activityId, "ref_inviter", "REFERRAL"));
        assertEquals(3, rewardLedgerService.bonusFor(activityId, "ref_inviter"));

        // Self referral -> 400 SELF_REFERRAL
        expectPostError("/api/referral/claim", referralBody("same_user", "same_user"), 400, "SELF_REFERRAL");

        // Invalid params -> 400 INVALID_PARAM (empty / numeric / control char)
        expectPostError("/api/referral/claim", referralBody("", "v1"), 400, "INVALID_PARAM");
        Map<String, Object> numeric = new LinkedHashMap<>();
        numeric.put("inviterId", 123);
        numeric.put("visitorId", "v1");
        expectPostError("/api/referral/claim", numeric, 400, "INVALID_PARAM");
        expectPostError("/api/referral/claim", referralBody("bad\nid", "v1"), 400, "INVALID_PARAM");

        // Draw reflects effectiveLimit 3 + 3 = 6 -> after 1 draw remaining 5
        JsonNode draw = postRaw("/api/draw", "{\"user_id\":\"ref_inviter\"}");
        assertEquals(5, draw.path("remaining_chances").asInt());

        // Persisted ledger structure
        Path ledgerFile = currentRewardsRoot.resolve("bonus-draws.json");
        assertTrue(Files.isRegularFile(ledgerFile));
        JsonNode ledger = objectMapper.readTree(Files.readString(ledgerFile, StandardCharsets.UTF_8));
        boolean foundEntry = false;
        for (int i = 0; i < ledger.path("entries").size(); i++) {
            JsonNode entry = ledger.path("entries").get(i);
            if (activityId.equals(entry.path("activityId").asString())
                    && "ref_inviter".equals(entry.path("userId").asString())) {
                assertEquals(3, entry.path("bonus").asInt());
                assertFalse(entry.path("updatedAt").asString().isBlank());
                foundEntry = true;
            }
        }
        assertTrue(foundEntry, "Ledger entries must persist ref_inviter bonus=3");
        int referralGrantCount = 0;
        for (int i = 0; i < ledger.path("grants").size(); i++) {
            JsonNode grant = ledger.path("grants").get(i);
            if (activityId.equals(grant.path("activityId").asString())
                    && "ref_inviter".equals(grant.path("userId").asString())
                    && "REFERRAL".equals(grant.path("kind").asString())) {
                referralGrantCount++;
                assertEquals(1, grant.path("delta").asInt());
            }
        }
        assertEquals(3, referralGrantCount);
    }

    @Test
    void resetClearsBonusAndInProgressUpdatePreservesBonus() throws Exception {
        String activityId = "demo_ootd_blackfriday_2026";

        // 1. Grant bonus via referral
        JsonNode claimed = postPayload("/api/referral/claim", referralBody("reset_inviter", "reset_visitor_1"));
        assertTrue(claimed.path("granted").asBoolean());
        assertEquals(1, claimed.path("inviterBonusTotal").asInt());
        assertEquals(4, claimed.path("inviterRemainingChances").asInt());

        JsonNode beforeReset = getJson("/api/rewards/chances", "userId", "reset_inviter");
        assertEquals(1, beforeReset.path("bonusDraws").asInt());
        assertEquals(4, beforeReset.path("effectiveLimit").asInt());
        assertEquals(4, beforeReset.path("remainingChances").asInt());
        assertEquals(1, rewardLedgerService.bonusFor(activityId, "reset_inviter"));

        // 2. Official /api/reset with same activity_id -> clears ledger and creates fresh runtime
        Map<String, Object> resetBody = new LinkedHashMap<>();
        resetBody.put("activity_id", activityId);
        resetBody.put("per_user_draws", 2);
        resetBody.put("per_user_wins", 1);
        Map<String, Object> timeWindow = new LinkedHashMap<>();
        timeWindow.put("start", "2026-01-01T00:00:00+00:00");
        timeWindow.put("end", "2026-12-31T23:59:59+00:00");
        timeWindow.put("timezone", "UTC");
        resetBody.put("time_window", timeWindow);
        List<Map<String, Object>> tiers = new ArrayList<>();
        Map<String, Object> tier = new LinkedHashMap<>();
        tier.put("prize_id", "T1_RESET");
        tier.put("probability", 1.0);
        tier.put("stock_total", 10);
        tiers.add(tier);
        resetBody.put("tiers", tiers);
        JsonNode reset = postPayload("/api/reset", resetBody);
        assertTrue(reset.path("ok").asBoolean());
        assertEquals("reset_ok", reset.path("status").asString());
        assertEquals(activityId, reset.path("activity_id").asString());

        JsonNode afterReset = getJson("/api/rewards/chances", "userId", "reset_inviter");
        assertEquals(2, afterReset.path("perUserDraws").asInt());
        assertEquals(0, afterReset.path("bonusDraws").asInt());
        assertEquals(2, afterReset.path("effectiveLimit").asInt());
        assertEquals(0, afterReset.path("drawsUsed").asInt());
        assertEquals(2, afterReset.path("remainingChances").asInt());
        assertEquals(0, rewardLedgerService.bonusFor(activityId, "reset_inviter"));

        String ledgerAfterReset = Files.readString(
                currentRewardsRoot.resolve("bonus-draws.json"), StandardCharsets.UTF_8);
        assertFalse(ledgerAfterReset.contains("reset_inviter"));

        // New base limit 2 applies: after 1 draw remaining = 1
        JsonNode drawAfterReset = postRaw("/api/draw", "{\"user_id\":\"reset_inviter\"}");
        assertEquals(1, drawAfterReset.path("remaining_chances").asInt());

        // 3. inProgress update preserves existing user bonus and applies new per_user_draws
        JsonNode keepClaim = postPayload("/api/referral/claim", referralBody("keep_inviter", "keep_visitor_1"));
        assertTrue(keepClaim.path("granted").asBoolean());
        assertEquals(3, keepClaim.path("inviterRemainingChances").asInt());
        assertEquals(1, rewardLedgerService.bonusFor(activityId, "keep_inviter"));

        ActivityRuntime runtime = activityManagerService.getActiveRuntime();
        assertNotNull(runtime);
        ActivityConfig oldCfg = runtime.getConfig();
        ActivityConfig newCfg = new ActivityConfig(
                oldCfg.schema_version(),
                oldCfg.activity_id(),
                oldCfg.source_prompt(),
                oldCfg.gameplay(),
                oldCfg.region(),
                oldCfg.locales(),
                oldCfg.default_locale(),
                oldCfg.time_window(),
                new Limits(4, oldCfg.limits().per_user_wins(), oldCfg.limits().reset_period()),
                oldCfg.tiers(),
                oldCfg.gameplay_rules(),
                oldCfg.assumptions(),
                oldCfg.ruleSummary(),
                oldCfg.h5_config());
        runtime.applyInProgressUpdate(newCfg);

        assertEquals(1, runtime.bonusDrawsFor("keep_inviter"));
        assertEquals(5, runtime.effectiveLimitFor("keep_inviter"));
        assertEquals(0, runtime.drawsUsedFor("keep_inviter"));
        assertEquals(5, runtime.remainingChancesFor("keep_inviter"));

        JsonNode afterInProgress = getJson("/api/rewards/chances", "userId", "keep_inviter");
        assertEquals(4, afterInProgress.path("perUserDraws").asInt());
        assertEquals(1, afterInProgress.path("bonusDraws").asInt());
        assertEquals(5, afterInProgress.path("effectiveLimit").asInt());
        assertEquals(0, afterInProgress.path("drawsUsed").asInt());
        assertEquals(5, afterInProgress.path("remainingChances").asInt());
    }

    @Test
    void baselineDrawWithoutBonusPreservesOriginal429SemanticsAndChancesValidation() throws Exception {
        JsonNode initial = getJson("/api/rewards/chances", "userId", "plain_user");
        assertEquals("plain_user", initial.path("userId").asString());
        assertEquals(3, initial.path("perUserDraws").asInt());
        assertEquals(0, initial.path("bonusDraws").asInt());
        assertEquals(3, initial.path("effectiveLimit").asInt());
        assertEquals(0, initial.path("drawsUsed").asInt());
        assertEquals(3, initial.path("remainingChances").asInt());

        JsonNode draw1 = postRaw("/api/draw", "{\"user_id\":\"plain_user\"}");
        assertEquals(2, draw1.path("remaining_chances").asInt());
        assertEquals(4, draw1.size());
        assertTrue(draw1.has("prize_id"));
        assertTrue(draw1.has("remaining_chances"));
        assertTrue(draw1.has("won"));
        assertTrue(draw1.has("prize_name"));

        JsonNode draw2 = postRaw("/api/draw", "{\"user_id\":\"plain_user\"}");
        assertEquals(1, draw2.path("remaining_chances").asInt());
        JsonNode draw3 = postRaw("/api/draw", "{\"user_id\":\"plain_user\"}");
        assertEquals(0, draw3.path("remaining_chances").asInt());

        JsonNode afterThree = getJson("/api/rewards/chances", "userId", "plain_user");
        assertEquals(3, afterThree.path("drawsUsed").asInt());
        assertEquals(3, afterThree.path("effectiveLimit").asInt());
        assertEquals(0, afterThree.path("remainingChances").asInt());

        MvcResult res = mockMvc.perform(post("/api/draw")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"user_id\":\"plain_user\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error").value("no_chances_left"))
                .andExpect(jsonPath("$.remaining_chances").value(0))
                .andReturn();
        JsonNode blockedBody = objectMapper.readTree(res.getResponse().getContentAsString());
        assertEquals(2, blockedBody.size(), "429 body must only contain error + remaining_chances");
        assertTrue(blockedBody.has("error"));
        assertTrue(blockedBody.has("remaining_chances"));
        assertFalse(blockedBody.has("code"));
        assertFalse(blockedBody.has("message"));

        // Rewards chances userId validation
        mockMvc.perform(get("/api/rewards/chances"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"))
                .andExpect(jsonPath("$.message").isString());
        mockMvc.perform(get("/api/rewards/chances").param("userId", ""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
        mockMvc.perform(get("/api/rewards/chances").param("userId", "u".repeat(129)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
    }

    private JsonNode getJson(String url, String... params) throws Exception {
        var requestBuilder = get(url);
        for (int i = 0; i + 1 < params.length; i += 2) {
            requestBuilder.param(params[i], params[i + 1]);
        }
        MvcResult res = mockMvc.perform(requestBuilder)
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    private JsonNode postPayload(String url, Map<String, Object> payload) throws Exception {
        MvcResult res = mockMvc.perform(post(url)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(payload)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    private JsonNode postRaw(String url, String rawJson) throws Exception {
        MvcResult res = mockMvc.perform(post(url)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(rawJson))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    private void expectPostError(String url, Map<String, Object> payload, int expectedStatus, String expectedCode)
            throws Exception {
        mockMvc.perform(post(url)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(payload)))
                .andExpect(status().is(expectedStatus))
                .andExpect(jsonPath("$.code").value(expectedCode))
                .andExpect(jsonPath("$.message").isString());
    }

    private Map<String, Object> buildPostBody(
            String userId,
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
            String hiddenSetId) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("userId", userId);
        map.put("nickname", nickname);
        map.put("gender", gender);
        map.put("topId", topId);
        map.put("bottomId", bottomId);
        map.put("styleTitle", styleTitle);
        map.put("comment", comment);
        map.put("previewImageUrl", previewImageUrl);
        map.put("origTotalUsd", origTotalUsd);
        map.put("promoTotalUsd", promoTotalUsd);
        map.put("guessGrade", guessGrade);
        map.put("hiddenSetId", hiddenSetId);
        return map;
    }

    @Test
    void firstShareBonusIsIdempotentAndCombinesWithFriendReferral() throws Exception {
        Map<String, Object> shareBody = Map.of("userId", "u_share_1");

        JsonNode first = postPayload("/api/referral/share-bonus", shareBody);
        assertTrue(first.path("granted").asBoolean());
        assertTrue(first.path("reason").isNull());
        assertEquals(1, first.path("inviterBonusTotal").asInt());
        assertEquals(4, first.path("inviterRemainingChances").asInt());

        JsonNode chances = getJson("/api/rewards/chances", "userId", "u_share_1");
        assertEquals(1, chances.path("bonusDraws").asInt());
        assertEquals(4, chances.path("remainingChances").asInt());

        JsonNode second = postPayload("/api/referral/share-bonus", shareBody);
        assertFalse(second.path("granted").asBoolean());
        assertEquals("already_claimed", second.path("reason").asString());
        assertEquals(1, second.path("inviterBonusTotal").asInt());
        assertEquals(4, second.path("inviterRemainingChances").asInt());

        JsonNode referral = postPayload("/api/referral/claim", referralBody("u_share_1", "u_friend_1"));
        assertTrue(referral.path("granted").asBoolean());
        assertEquals(2, referral.path("inviterBonusTotal").asInt());
        assertEquals(5, referral.path("inviterRemainingChances").asInt());

        expectPostError("/api/referral/share-bonus", Map.of("userId", "   "), 400, "INVALID_PARAM");
    }

    private static Map<String, Object> referralBody(String inviterId, String visitorId) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("inviterId", inviterId);
        map.put("visitorId", visitorId);
        return map;
    }

    private static JsonNode findPost(JsonNode posts, String postId) {
        for (int i = 0; i < posts.size(); i++) {
            JsonNode post = posts.get(i);
            if (postId.equals(post.path("postId").asString())) {
                return post;
            }
        }
        throw new AssertionError("post not found: " + postId);
    }
}
