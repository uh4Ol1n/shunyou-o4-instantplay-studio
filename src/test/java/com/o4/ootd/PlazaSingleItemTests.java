// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd;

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
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class PlazaSingleItemTests {

    @TempDir
    static Path tempRoot;

    private static Path currentTryonRoot;
    private static Path currentPlazaRoot;
    private static Path currentRewardsRoot;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws IOException {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        currentTryonRoot = tempRoot.resolve("tryon-single-" + suffix);
        currentPlazaRoot = tempRoot.resolve("plaza-single-" + suffix);
        currentRewardsRoot = tempRoot.resolve("rewards-single-" + suffix);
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

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build();
    }

    @Test
    void singleItemPostSucceedsStoresNoneAndDoesNotTriggerHiddenSet() throws Exception {
        JsonNode topOnly = postPayload("/api/plaza/posts", buildPostBody(
                "single_top", "单件上衣", "female", "C004", "NONE",
                "通勤单件上衣", "只展示上衣单件搭配，空槽使用 NONE。",
                "assets/tryon/C004_NONE.webp", 28.99, 23.99, "A"));
        JsonNode p101 = topOnly.path("post");
        assertEquals("P101", p101.path("postId").asString());
        assertEquals("C004", p101.path("topId").asString());
        assertEquals("NONE", p101.path("bottomId").asString());
        assertEquals("assets/tryon/C004_NONE.webp", p101.path("previewImageUrl").asString());
        assertTrue(p101.path("hiddenSetId").isNull());
        assertFalse(p101.path("isHiddenSet").asBoolean());
        assertEquals(5.0, p101.path("savedUsd").asDouble(), 0.0001);

        JsonNode bottomOnly = postPayload("/api/plaza/posts", buildPostBody(
                "single_bottom", "单件下装", "female", "NONE", "C002",
                "通勤单件下装", "只展示下装单件搭配，空槽使用 NONE。",
                "assets/tryon/NONE_C002.webp", 29.99, 22.99, "B"));
        JsonNode p102 = bottomOnly.path("post");
        assertEquals("P102", p102.path("postId").asString());
        assertEquals("NONE", p102.path("topId").asString());
        assertEquals("C002", p102.path("bottomId").asString());
        assertEquals("assets/tryon/NONE_C002.webp", p102.path("previewImageUrl").asString());
        assertTrue(p102.path("hiddenSetId").isNull());
        assertFalse(p102.path("isHiddenSet").asBoolean());

        // NONE slot must never trigger hidden set rules
        JsonNode maleNone = postPayload("/api/plaza/posts", buildPostBody(
                "single_male", "男单单件", "male", "T007", "NONE",
                "男装单件", "男款单件 T007 + NONE 不触发舞台隐藏羁绊。",
                "assets/tryon-male/T007_NONE.webp", 34.99, 26.99, "A"));
        assertTrue(maleNone.path("post").path("hiddenSetId").isNull());
        assertFalse(maleNone.path("post").path("isHiddenSet").asBoolean());

        JsonNode femaleNone = postPayload("/api/plaza/posts", buildPostBody(
                "single_female_none", "女单单件", "female", "NONE", "C062",
                "女装单件", "女款单件 NONE + C062 不触发星穹隐藏羁绊。",
                "assets/tryon/NONE_C062.webp", 27.99, 19.99, "A"));
        assertTrue(femaleNone.path("post").path("hiddenSetId").isNull());

        // Regression control: full hidden pair still triggers
        JsonNode fullPair = postPayload("/api/plaza/posts", buildPostBody(
                "single_full_pair", "完整羁绊", "male", "T007", "K008",
                "完整舞台羁绊", "双件完整搭配仍触发隐藏羁绊。",
                "assets/tryon-male/HIDDEN_STAGE.webp", 64.98, 49.98, "A"));
        assertEquals("HS_MALE_STAGE", fullPair.path("post").path("hiddenSetId").asString());
        assertTrue(fullPair.path("post").path("isHiddenSet").asBoolean());

        JsonNode list = getJson("/api/plaza/posts");
        assertEquals(12, list.path("total").asInt());
        JsonNode p101View = findPost(list.path("posts"), "P101");
        assertEquals("C004", p101View.path("topId").asString());
        assertEquals("NONE", p101View.path("bottomId").asString());
        assertEquals("assets/tryon/C004_NONE.webp", p101View.path("previewImageUrl").asString());
        JsonNode p102View = findPost(list.path("posts"), "P102");
        assertEquals("NONE", p102View.path("topId").asString());
        assertEquals("C002", p102View.path("bottomId").asString());
    }

    @Test
    void doubleNoneAndInvalidItemIdsReturn400() throws Exception {
        expectPostError("/api/plaza/posts", buildPostBody(
                "bad_double", "双空槽", "female", "NONE", "NONE",
                "双空槽", "上下装不能同时为 NONE。",
                "assets/tryon/NONE_NONE.webp", 19.99, 15.99, "B"), 400, "INVALID_PARAM");

        Map<String, Object> blankTop = buildPostBody(
                "bad_blank", "空白上衣", "female", "", "C002",
                "空白槽", "topId 不能为空白。",
                "assets/tryon/NONE_C002.webp", 19.99, 15.99, "B");
        expectPostError("/api/plaza/posts", blankTop, 400, "INVALID_PARAM");

        Map<String, Object> missingBottom = buildPostBody(
                "bad_missing", "缺失下装", "female", "C004", "C002",
                "缺失槽", "bottomId 不能缺失。",
                "assets/tryon/C004_C002.webp", 19.99, 15.99, "B");
        missingBottom.remove("bottomId");
        expectPostError("/api/plaza/posts", missingBottom, 400, "INVALID_PARAM");

        Map<String, Object> tooLong = buildPostBody(
                "bad_long", "超长商品", "female", "X".repeat(33), "C002",
                "超长槽", "itemId 超过 32 字符。",
                "assets/tryon/C004_C002.webp", 19.99, 15.99, "B");
        expectPostError("/api/plaza/posts", tooLong, 400, "INVALID_PARAM");

        Map<String, Object> nonString = buildPostBody(
                "bad_type", "非字符串", "female", "C004", "C002",
                "类型非法", "topId 必须为字符串。",
                "assets/tryon/C004_C002.webp", 19.99, 15.99, "B");
        nonString.put("topId", 123);
        expectPostError("/api/plaza/posts", nonString, 400, "INVALID_PARAM");
    }

    @Test
    void listLeaderboardAndLikeCompatibleWithSingleItemPosts() throws Exception {
        Map<String, Object> payload = buildPostBody(
                "single_author", "单件作者", "female", "C004", "NONE",
                "高省单件上衣", "单件上衣同样参与双榜与点赞。",
                "assets/tryon/C004_NONE.webp", 100.0, 50.0, "S");
        JsonNode created = postPayload("/api/plaza/posts", payload);
        assertEquals("P101", created.path("post").path("postId").asString());
        assertEquals("NONE", created.path("post").path("bottomId").asString());
        assertEquals(50.0, created.path("post").path("savedUsd").asDouble(), 0.0001);

        JsonNode hot = getJson("/api/plaza/posts");
        assertEquals(8, hot.path("total").asInt());
        JsonNode hotP101 = findPost(hot.path("posts"), "P101");
        assertEquals("NONE", hotP101.path("bottomId").asString());
        assertEquals(50.0, hotP101.path("savedUsd").asDouble(), 0.0001);
        assertEquals(7, hotP101.path("rank").asInt());

        JsonNode savings = getJson("/api/plaza/posts", "sort", "savings");
        assertEquals(8, savings.path("total").asInt());
        assertEquals("P101", savings.path("posts").get(0).path("postId").asString());
        assertEquals(1, savings.path("posts").get(0).path("rank").asInt());

        JsonNode female = getJson("/api/plaza/posts", "gender", "female");
        assertEquals(5, female.path("total").asInt());
        assertEquals("NONE", findPost(female.path("posts"), "P101").path("bottomId").asString());
        JsonNode male = getJson("/api/plaza/posts", "gender", "male");
        assertEquals(3, male.path("total").asInt());

        JsonNode leaderboard = getJson("/api/plaza/leaderboard", "userId", "single_author");
        assertEquals(8, leaderboard.path("hotTop10").size());
        assertEquals(8, leaderboard.path("savingsTop10").size());
        assertEquals("P101", leaderboard.path("savingsTop10").get(0).path("postId").asString());
        assertEquals(7, leaderboard.path("myCard").path("rank").asInt());

        JsonNode like1 = postPayload("/api/plaza/posts/P101/like", Map.of("userId", "fan_1"));
        assertTrue(like1.path("liked").asBoolean());
        assertEquals(1, like1.path("likes").asInt());
        assertEquals(7, like1.path("rank").asInt());
        assertFalse(like1.path("authorBonusTriggered").asBoolean());

        JsonNode viewerList = getJson("/api/plaza/posts", "userId", "fan_1");
        assertTrue(findPost(viewerList.path("posts"), "P101").path("likedByMe").asBoolean());

        expectPostError("/api/plaza/posts/P101/like", Map.of("userId", "single_author"), 400, "SELF_LIKE");

        JsonNode like2 = postPayload("/api/plaza/posts/P101/like", Map.of("userId", "fan_2"));
        assertEquals(2, like2.path("likes").asInt());
        assertFalse(like2.path("authorBonusTriggered").asBoolean());
        JsonNode like3 = postPayload("/api/plaza/posts/P101/like", Map.of("userId", "fan_3"));
        assertEquals(3, like3.path("likes").asInt());
        assertEquals(7, like3.path("rank").asInt());
        assertTrue(like3.path("authorBonusTriggered").asBoolean());
        assertEquals(1, like3.path("authorBonusDelta").asInt());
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
            String guessGrade) {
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
