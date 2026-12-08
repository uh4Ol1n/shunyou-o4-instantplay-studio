package com.o4.ootd;

import com.sun.net.httpserver.HttpServer;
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
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class AiConfigEngineTests {

    private static final Pattern PATH_RE = Pattern.compile("^[^.\\[\\]\\s]+(\\[\\d+\\])*(\\.[^.\\[\\]\\s]+(\\[\\d+\\])*)*$");
    private static final Pattern SHA_RE = Pattern.compile("^[0-9a-f]{64}$");

    @TempDir
    static Path tempLogsDir;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) {
        registry.add("o4.logs-dir", () -> tempLogsDir.resolve("logs").toString());
        registry.add("o4.ai.api-key", () -> "");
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
    void runBatchProducesAll14ValidOutputsAndExactSha256(@TempDir Path batchRoot) throws Exception {
        String body = objectMapper.writeValueAsString(Map.of(
                "outDir", batchRoot.toString(),
                "inputsPath", "official_materials/O4/O4_一键小游戏_资料包/06_需求评测集/inputs.json"
        ));

        MvcResult res = mockMvc.perform(post("/api/eval/run-batch")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.totalTasks").value(14))
                .andExpect(jsonPath("$.data.passedCount").value(14))
                .andExpect(jsonPath("$.data.sha256VerifiedCount").value(14))
                .andReturn();

        JsonNode root = objectMapper.readTree(res.getResponse().getContentAsString());
        assertEquals(14, root.path("data").path("results").size());

        // Verify all 14 files + exact byte SHA-256
        String[] tids = {"G01", "G02", "G03", "G04", "G05", "G06", "G07", "G08",
                "M01", "M02", "M03", "M04", "X01", "X02"};
        for (String tid : tids) {
            Path evalPath = batchRoot.resolve("eval_outputs").resolve(tid + ".json");
            Path logPath = batchRoot.resolve("ai_log").resolve(tid + ".json");
            assertTrue(Files.isRegularFile(evalPath), "Missing " + evalPath);
            assertTrue(Files.isRegularFile(logPath), "Missing " + logPath);

            byte[] evalBytes = Files.readAllBytes(evalPath);
            String expectedSha = sha256Hex(evalBytes);

            JsonNode evalJson = objectMapper.readTree(evalBytes);
            JsonNode logJson = objectMapper.readTree(Files.readAllBytes(logPath));
            assertEquals(tid, evalJson.path("task_id").asString());
            assertEquals("ai_log/" + tid + ".json", evalJson.path("log_ref").asString());
            assertEquals(tid, logJson.path("task_id").asString());
            assertEquals("eval_outputs/" + tid + ".json", logJson.path("output_file").asString());
            String loggedSha = logJson.path("output_sha256").asString();
            assertTrue(SHA_RE.matcher(loggedSha).matches());
            assertEquals(expectedSha, loggedSha);
            assertTrue(logJson.path("calls").isArray() && !logJson.path("calls").isEmpty());
        }

        // Spot-check DST, serialization, assumptions, changes, and X-cases
        JsonNode g01 = objectMapper.readTree(batchRoot.resolve("eval_outputs/G01.json").toFile());
        assertEquals("generated", g01.path("status").asString());
        assertEquals("MENA", g01.path("config").path("region").asString());
        assertEquals("ar", g01.path("config").path("default_locale").asString());
        assertEquals(4, g01.path("config").path("tiers").size());
        // free_shipping & points must omit null currency
        assertFalse(g01.path("config").path("tiers").get(2).path("reward").has("currency"));
        assertFalse(g01.path("config").path("tiers").get(3).path("reward").has("currency"));
        assertEquals(6, g01.path("config").path("h5_config").path("featuredItems").size());
        assertEquals(7, g01.path("config").path("h5_config").path("outfitSets").size());
        // G01 assumptions must not duplicate explicit limits
        for (JsonNode a : g01.path("config").path("assumptions")) {
            assertFalse(a.path("value").asString("").isBlank());
            assertNotEquals("limits.per_user_draws", a.path("path").asString());
            assertNotEquals("limits.per_user_wins", a.path("path").asString());
            assertNotEquals("limits.reset_period", a.path("path").asString());
        }

        JsonNode g02 = objectMapper.readTree(batchRoot.resolve("eval_outputs/G02.json").toFile());
        assertEquals("checkin", g02.path("config").path("gameplay").asString());
        assertEquals(7, g02.path("config").path("gameplay_rules").path("checkin_days_required").asInt());
        assertTrue(g02.path("config").path("limits").has("per_user_wins"));
        assertTrue(g02.path("config").path("limits").get("per_user_wins").isNull());

        JsonNode g03 = objectMapper.readTree(batchRoot.resolve("eval_outputs/G03.json").toFile());
        assertTrue(g03.path("config").path("time_window").path("start").asString().endsWith("-05:00"));
        assertEquals("daily", g03.path("config").path("limits").path("reset_period").asString());

        JsonNode g05 = objectMapper.readTree(batchRoot.resolve("eval_outputs/G05.json").toFile());
        assertEquals("Australia/Sydney", g05.path("config").path("time_window").path("timezone").asString());
        assertTrue(g05.path("config").path("time_window").path("start").asString().endsWith("+10:00"),
                "June in Sydney must be AEST +10:00");

        JsonNode g06 = objectMapper.readTree(batchRoot.resolve("eval_outputs/G06.json").toFile());
        assertEquals("GBP", g06.path("config").path("tiers").get(0).path("reward").path("currency").asString());
        assertEquals(400, g06.path("config").path("tiers").get(0).path("stock_total").asInt());
        assertTrue(g06.path("config").path("time_window").path("start").asString().endsWith("+00:00"));

        JsonNode m01 = objectMapper.readTree(batchRoot.resolve("eval_outputs/M01.json").toFile());
        assertEquals("modified", m01.path("status").asString());
        assertEquals("G01", m01.path("base_task").asString());
        assertEquals(50, m01.path("config").path("tiers").get(0).path("stock_total").asInt());
        assertTrue(m01.path("changes").isArray() && !m01.path("changes").isEmpty());
        for (JsonNode c : m01.path("changes")) {
            assertTrue(PATH_RE.matcher(c.path("path").asString()).matches(), "Invalid PATH_RE: " + c.path("path"));
        }

        JsonNode m02 = objectMapper.readTree(batchRoot.resolve("eval_outputs/M02.json").toFile());
        assertEquals("modified", m02.path("status").asString());
        assertEquals(2, m02.path("config").path("limits").path("per_user_draws").asInt());

        JsonNode m03 = objectMapper.readTree(batchRoot.resolve("eval_outputs/M03.json").toFile());
        assertEquals("reused", m03.path("status").asString());
        assertEquals("SA", m03.path("config").path("region").asString());
        assertEquals("SAR", m03.path("config").path("tiers").get(0).path("reward").path("currency").asString());
        assertEquals("SAR", m03.path("config").path("tiers").get(1).path("reward").path("currency").asString());
        assertFalse(m03.path("config").path("tiers").get(2).path("reward").has("currency"));
        assertEquals("沙特阿拉伯站大促穿搭 · 选 2 件单品并猜大促折后总价",
                m03.path("config").path("h5_config").path("challengeTitle").asString());
        String m03Summary = m03.path("config").path("ruleSummary").asString();
        assertTrue(m03Summary.startsWith("【沙特阿拉伯站 · "));
        assertFalse(m03Summary.contains("中东"));

        boolean sawM03DefaultLocale = false;
        boolean sawM03Timezone = false;
        for (JsonNode a : m03.path("config").path("assumptions")) {
            String path = a.path("path").asString();
            String value = a.path("value").asString();
            String reason = a.path("reason").asString();
            assertFalse(reason.contains("MENA"), "Stale MENA in assumption reason: " + reason);
            assertFalse(value.contains("MENA"), "Stale MENA in assumption value: " + value);
            assertFalse(reason.contains("USD"), "Stale USD in assumption reason: " + reason);
            assertFalse(value.contains("USD"), "Stale USD in assumption value: " + value);
            if ("default_locale".equals(path)) {
                sawM03DefaultLocale = true;
                assertEquals("需求未指定默认语言，按 SA 站点主语言设为 ar", reason);
            } else if ("time_window.timezone".equals(path)) {
                sawM03Timezone = true;
                assertEquals("需求未指定时区，使用 SA 站点默认时区 Asia/Riyadh", reason);
            }
        }
        assertTrue(sawM03DefaultLocale);
        assertTrue(sawM03Timezone);

        JsonNode m03Log = objectMapper.readTree(batchRoot.resolve("ai_log/M03.json").toFile());
        String m03RawOutput = m03Log.path("calls").get(0).path("raw_output").asString();
        assertFalse(m03RawOutput.contains("沙特阿拉伯站沙特阿拉伯站"));
        assertFalse(m03RawOutput.contains("按 MENA 站点"));
        assertFalse(m03RawOutput.contains("使用 MENA 站点"));
        assertTrue(m03RawOutput.contains("沙特阿拉伯站大促穿搭"));

        JsonNode m04 = objectMapper.readTree(batchRoot.resolve("eval_outputs/M04.json").toFile());
        assertEquals("reused", m04.path("status").asString());
        assertEquals("IE", m04.path("config").path("region").asString());
        assertEquals("Europe/Dublin", m04.path("config").path("time_window").path("timezone").asString());
        assertEquals("2026-12-01T00:00:00+00:00", m04.path("config").path("time_window").path("start").asString());
        assertEquals("EUR", m04.path("config").path("tiers").get(0).path("reward").path("currency").asString());
        assertEquals("爱尔兰站年末大促穿搭 · 选 2 件单品并猜大促折后总价",
                m04.path("config").path("h5_config").path("challengeTitle").asString());

        JsonNode x01 = objectMapper.readTree(batchRoot.resolve("eval_outputs/X01.json").toFile());
        assertEquals("blocked", x01.path("status").asString());
        assertTrue(x01.get("config").isNull());
        assertEquals("invalid", x01.path("issues").get(0).path("type").asString());

        JsonNode x02 = objectMapper.readTree(batchRoot.resolve("eval_outputs/X02.json").toFile());
        assertEquals("clarification_required", x02.path("status").asString());
        assertTrue(x02.get("config").isNull());
        assertEquals("ambiguous", x02.path("issues").get(0).path("type").asString());
        assertTrue(x02.path("questions").size() >= 1);
    }

    @Test
    void complianceGuardrailsBlockRealBrandsAndPiiAndSanitizeLogs() throws Exception {
        // Empty prompt -> 400 / 40001
        mockMvc.perform(post("/api/ai/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"prompt\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40001));

        // Real brand -> 200 / blocked
        mockMvc.perform(post("/api/ai/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"prompt\":\"美国站抽 Nike 运动鞋，每人 3 次\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("blocked"))
                .andExpect(jsonPath("$.data.draftId").value(nullValue()))
                .andExpect(jsonPath("$.data.config").value(nullValue()))
                .andExpect(jsonPath("$.data.issues[0].type").value("invalid"));

        // PII -> 200 / blocked + redacted in /api/logs/ai
        mockMvc.perform(post("/api/ai/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"prompt\":\"美国站转盘活动，联系人 13812345678 邮箱 ops@testcorp.com\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("blocked"))
                .andExpect(jsonPath("$.data.config").value(nullValue()));

        MvcResult logsRes = mockMvc.perform(get("/api/logs/ai").param("limit", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andReturn();
        String logsBody = logsRes.getResponse().getContentAsString();
        assertFalse(logsBody.contains("13812345678"));
        assertFalse(logsBody.contains("ops@testcorp.com"));
    }

    @Test
    void confirmInProgressUpdatePreservesStatsAndRollbackTracksIsActive() throws Exception {
        // 1. Generate valid active-window activity
        MvcResult genRes = mockMvc.perform(post("/api/ai/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "prompt", "新加坡站会员日做一个转盘，奖品是 30 新加坡元券共 200 张，每人整场 1 次机会，不限中奖次数，活动 2026 年 1 月 1 日至 2026 年 12 月 31 日，英语。"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("generated"))
                .andReturn();

        JsonNode genJson = objectMapper.readTree(genRes.getResponse().getContentAsString());
        String draftId1 = genJson.path("data").path("draftId").asString();
        String activityId = genJson.path("data").path("activityId").asString();
        assertNotNull(draftId1);

        // 2. Confirm v1 and activate
        mockMvc.perform(post("/api/activities/confirm")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("draftId", draftId1, "activateNow", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.version").value(1))
                .andExpect(jsonPath("$.data.isActive").value(true));

        // Verify /versions works via both concrete id and "active" alias
        mockMvc.perform(get("/api/activities/active/versions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].version").value(1))
                .andExpect(jsonPath("$.data[0].isActive").value(true));

        // 3. Perform 1 draw (exhausting user u_m2's 1 chance)
        mockMvc.perform(post("/api/draw")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"user_id\":\"u_m2\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.remaining_chances").value(0));

        mockMvc.perform(post("/api/draw")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"user_id\":\"u_m2\"}"))
                .andExpect(status().isTooManyRequests());

        // 4. Modify in-progress: increase draws from 1 to 2
        MvcResult modRes = mockMvc.perform(post("/api/ai/modify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "baseActivityId", activityId,
                                "prompt", "活动正在进行中，把每人参与机会从 1 次改为 2 次。",
                                "inProgress", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("modified"))
                .andExpect(jsonPath("$.data.inProgress").value(true))
                .andExpect(jsonPath("$.data.changes[0].path").value("limits.per_user_draws"))
                .andExpect(jsonPath("$.data.changes[0].before").value(1))
                .andExpect(jsonPath("$.data.changes[0].after").value(2))
                .andReturn();

        String draftId2 = objectMapper.readTree(modRes.getResponse().getContentAsString())
                .path("data").path("draftId").asString();

        // 5. Confirm in-progress update -> v2 active, stats preserved, u_m2 gets 1 more draw!
        mockMvc.perform(post("/api/activities/confirm")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("draftId", draftId2, "activateNow", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.version").value(2))
                .andExpect(jsonPath("$.data.isActive").value(true));

        mockMvc.perform(post("/api/draw")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"user_id\":\"u_m2\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.remaining_chances").value(0));

        mockMvc.perform(get("/api/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total_draws").value(2))
                .andExpect(jsonPath("$.unique_users").value(1));

        mockMvc.perform(get("/api/activities/" + activityId + "/versions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(2)))
                .andExpect(jsonPath("$.data[0].isActive").value(false))
                .andExpect(jsonPath("$.data[1].isActive").value(true));

        // 6. Rollback via "active" alias to v1 -> v1 becomes active, stats still preserved
        mockMvc.perform(post("/api/activities/active/rollback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetVersion\": 1.5}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40001));

        mockMvc.perform(post("/api/activities/active/rollback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetVersion\": 1}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0));

        mockMvc.perform(get("/api/activities/active/versions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].isActive").value(true))
                .andExpect(jsonPath("$.data[1].isActive").value(false));

        // Reject missing/unknown confirm requests
        mockMvc.perform(post("/api/activities/confirm")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"draftId\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40001));

        mockMvc.perform(post("/api/activities/confirm")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"draftId\":\"non_existent_draft\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(40003));
    }

    @Test
    void externalLlmHttpClientWorksAndNeverLeaksApiKeyAndDegradesOnFailure() throws Exception {
        AtomicReference<String> observedAuth = new AtomicReference<>();
        AtomicReference<Boolean> returnError = new AtomicReference<>(false);

        String validConfigJson = """
                {
                  "status": "generated",
                  "ruleSummary": "【美国站 · 2026-11-27 至 2026-11-30】LLM 生成测试配置。",
                  "config": {
                    "schema_version": "o4-v1",
                    "activity_id": "us_llm_mock_2026",
                    "source_prompt": "美国站黑五转盘",
                    "gameplay": "wheel",
                    "region": "US",
                    "locales": ["en"],
                    "default_locale": "en",
                    "time_window": {
                      "start": "2026-11-27T00:00:00-05:00",
                      "end": "2026-11-30T23:59:59-05:00",
                      "timezone": "America/New_York"
                    },
                    "limits": {
                      "per_user_draws": 3,
                      "per_user_wins": 1,
                      "reset_period": "none"
                    },
                    "tiers": [
                      {
                        "prize_id": "T1_COUPON_25",
                        "probability": 0.1,
                        "stock_total": 100,
                        "reward": { "type": "coupon", "value": 25, "currency": "USD" },
                        "i18n": { "en": { "name": "USD 25 Coupon" } }
                      }
                    ],
                    "gameplay_rules": {},
                    "assumptions": []
                  }
                }
                """;

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/chat/completions", exchange -> {
            observedAuth.set(exchange.getRequestHeaders().getFirst("Authorization"));
            byte[] respBytes;
            int status;
            if (Boolean.TRUE.equals(returnError.get())) {
                status = 500;
                respBytes = "{\"error\":\"upstream_error\"}".getBytes(StandardCharsets.UTF_8);
            } else {
                status = 200;
                String wrapped = objectMapper.writeValueAsString(Map.of(
                        "choices", new Object[]{
                                Map.of("message", Map.of("content", "```json\n" + validConfigJson + "\n```"))
                        }
                ));
                respBytes = wrapped.getBytes(StandardCharsets.UTF_8);
            }
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, respBytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(respBytes);
            }
        });
        server.start();

        try {
            String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
            String secretKey = "sk-test-secret-do-not-leak";

            // 1. Success via real HttpClient -> localhost HttpServer
            MvcResult okRes = mockMvc.perform(post("/api/ai/generate")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "prompt", "给美国站做一个黑五转盘",
                                    "apiKey", secretKey,
                                    "baseUrl", baseUrl,
                                    "model", "mock-llm-v1"
                            ))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("generated"))
                    .andExpect(jsonPath("$.data.activityId").value("us_llm_mock_2026"))
                    .andExpect(jsonPath("$.data.aiLog.mode").value("llm"))
                    .andExpect(jsonPath("$.data.config.h5_config.outfitSets", hasSize(7)))
                    .andReturn();

            assertEquals("Bearer " + secretKey, observedAuth.get());
            assertFalse(okRes.getResponse().getContentAsString().contains(secretKey));

            // 2. Upstream 500 -> graceful degradation to fallback
            returnError.set(true);
            MvcResult fallbackRes = mockMvc.perform(post("/api/ai/generate")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "prompt", "给日本站做一个双 12 签到，连续签到 7 天后抽 1 次，奖品是 500 积分共 1000 份，每人整场 1 次机会，日语。",
                                    "apiKey", secretKey,
                                    "baseUrl", baseUrl,
                                    "model", "mock-llm-v1"
                            ))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("generated"))
                    .andExpect(jsonPath("$.data.aiLog.mode").value("fallback"))
                    .andExpect(jsonPath("$.data.aiLog.calls", hasSize(2)))
                    .andReturn();

            assertFalse(fallbackRes.getResponse().getContentAsString().contains(secretKey));

            // Verify /api/logs/ai never contains apiKey
            MvcResult logsRes = mockMvc.perform(get("/api/logs/ai").param("limit", "20"))
                    .andExpect(status().isOk())
                    .andReturn();
            assertFalse(logsRes.getResponse().getContentAsString().contains(secretKey));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void invalidCalendarDatesAndReversedDatesReturnBlockedWithTimeWindowPath() throws Exception {
        // Invalid calendar date on generate (Feb 30)
        mockMvc.perform(post("/api/ai/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "prompt", "给美国站做一个转盘，奖品 50 美元券 100 张，每人 3 次机会，活动从 2 月 30 日到 3 月 5 日。"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("blocked"))
                .andExpect(jsonPath("$.data.draftId").value(nullValue()))
                .andExpect(jsonPath("$.data.config").value(nullValue()))
                .andExpect(jsonPath("$.data.issues[0].path").value("time_window"))
                .andExpect(jsonPath("$.data.issues[0].type").value("invalid"));

        // Invalid calendar date on modify (Apr 31)
        mockMvc.perform(post("/api/ai/modify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "baseActivityId", "demo_ootd_blackfriday_2026",
                                "prompt", "把活动时间改为 4 月 31 日到 5 月 5 日",
                                "inProgress", false
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("blocked"))
                .andExpect(jsonPath("$.data.draftId").value(nullValue()))
                .andExpect(jsonPath("$.data.config").value(nullValue()))
                .andExpect(jsonPath("$.data.issues[0].path").value("time_window"))
                .andExpect(jsonPath("$.data.issues[0].type").value("invalid"));

        // Reversed dates (12-10 to 12-05) -> validateConfig failure maps to time_window
        mockMvc.perform(post("/api/ai/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "prompt", "给美国站做一个转盘，奖品 50 美元券 100 张，每人 3 次机会，活动从 12 月 10 日到 12 月 5 日。"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("blocked"))
                .andExpect(jsonPath("$.data.draftId").value(nullValue()))
                .andExpect(jsonPath("$.data.config").value(nullValue()))
                .andExpect(jsonPath("$.data.issues[0].path").value("time_window"))
                .andExpect(jsonPath("$.data.issues[0].type").value("invalid"));
    }

    @Test
    void combinedDrawAndWinLimitModificationAppliesOrBlocksWithAccuratePath() throws Exception {
        // 1. Combined valid modification: draws 3 -> 2, wins = 1
        mockMvc.perform(post("/api/ai/modify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "baseActivityId", "demo_ootd_blackfriday_2026",
                                "prompt", "把参与机会改为 2 次，最多中奖 1 次",
                                "inProgress", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("modified"))
                .andExpect(jsonPath("$.data.config.limits.per_user_draws").value(2))
                .andExpect(jsonPath("$.data.config.limits.per_user_wins").value(1))
                .andExpect(jsonPath("$.data.changes[0].path").value("limits.per_user_draws"))
                .andExpect(jsonPath("$.data.changes[0].before").value(3))
                .andExpect(jsonPath("$.data.changes[0].after").value(2));

        // 2. Combined invalid modification: draws 2 < wins 5 -> blocked on limits.per_user_wins
        mockMvc.perform(post("/api/ai/modify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "baseActivityId", "demo_ootd_blackfriday_2026",
                                "prompt", "把参与机会改为 2 次，最多中奖 5 次",
                                "inProgress", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("blocked"))
                .andExpect(jsonPath("$.data.draftId").value(nullValue()))
                .andExpect(jsonPath("$.data.config").value(nullValue()))
                .andExpect(jsonPath("$.data.issues[0].path").value("limits.per_user_wins"))
                .andExpect(jsonPath("$.data.issues[0].type").value("invalid"));

        // 3. Combined modification with unlimited wins: draws 3 -> 4, wins -> null
        mockMvc.perform(post("/api/ai/modify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "baseActivityId", "demo_ootd_blackfriday_2026",
                                "prompt", "把参与机会改为 4 次，不限中奖次数",
                                "inProgress", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("modified"))
                .andExpect(jsonPath("$.data.config.limits.per_user_draws").value(4))
                .andExpect(jsonPath("$.data.config.limits.per_user_wins").value(nullValue()));
    }

    @Test
    void partialLlmH5ConfigGetsBackfilledFromCatalog() throws Exception {
        String partialH5Json = """
                {
                  "status": "generated",
                  "ruleSummary": "【美国站 · 2026-11-27 至 2026-11-30】部分 h5_config 回填测试。",
                  "config": {
                    "schema_version": "o4-v1",
                    "activity_id": "us_partial_h5_2026",
                    "source_prompt": "美国站黑五转盘",
                    "gameplay": "wheel",
                    "region": "US",
                    "locales": ["en"],
                    "default_locale": "en",
                    "time_window": {
                      "start": "2026-11-27T00:00:00-05:00",
                      "end": "2026-11-30T23:59:59-05:00",
                      "timezone": "America/New_York"
                    },
                    "limits": {
                      "per_user_draws": 3,
                      "per_user_wins": 1,
                      "reset_period": "none"
                    },
                    "tiers": [
                      {
                        "prize_id": "T1_COUPON_25",
                        "probability": 0.1,
                        "stock_total": 100,
                        "reward": { "type": "coupon", "value": 25, "currency": "USD" },
                        "i18n": { "en": { "name": "USD 25 Coupon" } }
                      }
                    ],
                    "gameplay_rules": {},
                    "assumptions": [],
                    "h5_config": {
                      "templateType": "ootd_price_box",
                      "challengeTitle": "Custom Title",
                      "challengeHint": "Custom Hint",
                      "pickCount": 2,
                      "featuredItems": [],
                      "outfitSets": null
                    }
                  }
                }
                """;

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/chat/completions", exchange -> {
            String wrapped = objectMapper.writeValueAsString(Map.of(
                    "choices", new Object[]{
                            Map.of("message", Map.of("content", partialH5Json))
                    }
            ));
            byte[] respBytes = wrapped.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, respBytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(respBytes);
            }
        });
        server.start();
        try {
            String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
            mockMvc.perform(post("/api/ai/generate")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "prompt", "给美国站做一个黑五转盘",
                                    "apiKey", "sk-test-partial-h5",
                                    "baseUrl", baseUrl,
                                    "model", "mock-llm-v1"
                            ))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.aiLog.mode").value("llm"))
                    .andExpect(jsonPath("$.data.config.h5_config.challengeTitle").value("Custom Title"))
                    .andExpect(jsonPath("$.data.config.h5_config.featuredItems", hasSize(6)))
                    .andExpect(jsonPath("$.data.config.h5_config.outfitSets", hasSize(7)));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void crossSiteReuseOntoSaUpdatesTitleAndAssumptionReasons() throws Exception {
        // 1. Generate MENA base activity (with default_locale and time_window.timezone assumptions)
        MvcResult genRes = mockMvc.perform(post("/api/ai/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "prompt", "给中东与北非站做一个年末大促幸运转盘，四档奖品从高到低依次是：50 美元券、15 美元券、免邮、100 积分，每人整场 3 次机会，最多中 1 次，活动 11 月 20 日至 12 月 5 日，阿拉伯语和英语。"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("generated"))
                .andReturn();

        JsonNode genJson = objectMapper.readTree(genRes.getResponse().getContentAsString());
        String draftId = genJson.path("data").path("draftId").asString();
        String baseActivityId = genJson.path("data").path("activityId").asString();

        // 2. Confirm without changing active demo activity
        mockMvc.perform(post("/api/activities/confirm")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("draftId", draftId, "activateNow", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0));

        // 3. Cross-site reuse onto SA
        MvcResult reuseRes = mockMvc.perform(post("/api/ai/modify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "baseActivityId", baseActivityId,
                                "prompt", "把刚才的中东转盘复制一份给沙特阿拉伯站，币种换成沙特里亚尔，时间和次数保持不变，阿拉伯语和英语。",
                                "inProgress", false
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("reused"))
                .andExpect(jsonPath("$.data.config.region").value("SA"))
                .andExpect(jsonPath("$.data.config.h5_config.challengeTitle")
                        .value("沙特阿拉伯站大促穿搭 · 选 2 件单品并猜大促折后总价"))
                .andReturn();

        JsonNode reuseData = objectMapper.readTree(reuseRes.getResponse().getContentAsString()).path("data");
        JsonNode assumptions = reuseData.path("config").path("assumptions");
        assertTrue(assumptions.isArray() && !assumptions.isEmpty());
        boolean checkedDefaultLocale = false;
        boolean checkedTimezone = false;
        for (JsonNode item : assumptions) {
            String path = item.path("path").asString();
            String reason = item.path("reason").asString();
            assertFalse(reason.contains("MENA"), "Expected SA instead of MENA in reason: " + reason);
            if ("default_locale".equals(path)) {
                checkedDefaultLocale = true;
                assertTrue(reason.contains("SA"), "Expected SA in default_locale reason: " + reason);
            } else if ("time_window.timezone".equals(path)) {
                checkedTimezone = true;
                assertTrue(reason.contains("SA"), "Expected SA in timezone reason: " + reason);
            }
        }
        assertTrue(checkedDefaultLocale, "Expected default_locale assumption to be present");
        assertTrue(checkedTimezone, "Expected time_window.timezone assumption to be present");
    }

    @Test
    void crossSiteReuseOntoDifferentTimezoneAndLocaleSiteKeepsAssumptionsConsistent() throws Exception {
        // 1. Generate bare MENA activity with explicit dates only (so locales, default_locale, time_window.timezone, tiers[*].reward are assumed)
        MvcResult genRes = mockMvc.perform(post("/api/ai/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "prompt", "给中东与北非站做一个幸运转盘，活动 12 月 1 日至 12 月 31 日。"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("generated"))
                .andReturn();

        JsonNode genJson = objectMapper.readTree(genRes.getResponse().getContentAsString());
        String draftId = genJson.path("data").path("draftId").asString();
        String baseActivityId = genJson.path("data").path("activityId").asString();

        mockMvc.perform(post("/api/activities/confirm")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("draftId", draftId, "activateNow", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0));

        // 2. Cross-site reuse onto JP without specifying dates/timezone/language
        MvcResult reuseRes = mockMvc.perform(post("/api/ai/modify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "baseActivityId", baseActivityId,
                                "prompt", "把活动复制一份给日本站，币种换成日元。",
                                "inProgress", false
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.status").value("reused"))
                .andExpect(jsonPath("$.data.config.region").value("JP"))
                .andExpect(jsonPath("$.data.config.h5_config.challengeTitle")
                        .value("日本站大促穿搭 · 选 2 件单品并猜大促折后总价"))
                .andReturn();

        JsonNode cfg = objectMapper.readTree(reuseRes.getResponse().getContentAsString()).path("data").path("config");
        assertEquals("Asia/Riyadh", cfg.path("time_window").path("timezone").asString());
        assertEquals("ar", cfg.path("default_locale").asString());

        boolean sawTimezone = false;
        boolean sawLocales = false;
        boolean sawDefaultLocale = false;
        boolean sawReward = false;
        for (JsonNode item : cfg.path("assumptions")) {
            String path = item.path("path").asString();
            String value = item.path("value").asString();
            String reason = item.path("reason").asString();
            assertFalse(reason.contains("MENA"), "Stale MENA in reason: " + reason);
            if ("time_window.timezone".equals(path)) {
                sawTimezone = true;
                assertEquals("Asia/Riyadh", value);
                assertFalse(reason.contains("使用 JP 站点默认时区"), "False JP default tz claim: " + reason);
                assertTrue(reason.contains("沿用原活动时区 Asia/Riyadh"), "Expected truthful retained tz reason: " + reason);
            } else if ("locales".equals(path)) {
                sawLocales = true;
                assertEquals("ar", value);
                assertFalse(reason.contains("默认使用站点主语言 ja"), "Contradictory locales reason: " + reason);
                assertTrue(reason.contains("沿用原活动语言设置"), "Expected truthful retained locales reason: " + reason);
            } else if ("default_locale".equals(path)) {
                sawDefaultLocale = true;
                assertEquals("ar", value);
                assertFalse(reason.contains("按 JP 站点主语言设为 ar"), "Contradictory default_locale reason: " + reason);
                assertFalse(reason.contains("使用站点主语言 ar"), "Contradictory default_locale reason: " + reason);
                assertEquals("沿用原活动默认语言 ar", reason);
            } else if ("tiers[*].reward".equals(path)) {
                sawReward = true;
                assertTrue(value.contains("JPY"), "Expected JPY in tiers[*].reward value: " + value);
                assertFalse(value.contains("USD"), "Stale USD in tiers[*].reward value: " + value);
                assertTrue(reason.contains("JPY"), "Expected JPY in tiers[*].reward reason: " + reason);
            }
        }
        assertTrue(sawTimezone, "Expected time_window.timezone assumption");
        assertTrue(sawLocales, "Expected locales assumption");
        assertTrue(sawDefaultLocale, "Expected default_locale assumption");
        assertTrue(sawReward, "Expected tiers[*].reward assumption");
    }

    private static String sha256Hex(byte[] bytes) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] digest = md.digest(bytes);
        StringBuilder sb = new StringBuilder();
        for (byte b : digest) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }
}
