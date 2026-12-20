package com.o4.ootd;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class OfflineFallbackRegressionTests {

    @TempDir
    static Path tempRoot;

    private static Path tryonRoot;
    private static Path cartRoot;
    private static Path plazaRoot;
    private static Path rewardsRoot;
    private static Path logsRoot;
    private static int closedWorkerPort;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws IOException {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        tryonRoot = tempRoot.resolve("offline-tryon-" + suffix);
        cartRoot = tempRoot.resolve("offline-cart-" + suffix);
        plazaRoot = tempRoot.resolve("offline-plaza-" + suffix);
        rewardsRoot = tempRoot.resolve("offline-rewards-" + suffix);
        logsRoot = tempRoot.resolve("offline-logs-" + suffix);
        Files.createDirectories(tryonRoot);
        Files.createDirectories(cartRoot);
        Files.createDirectories(plazaRoot);
        Files.createDirectories(rewardsRoot);
        Files.createDirectories(logsRoot);

        try (ServerSocket socket = new ServerSocket(0)) {
            closedWorkerPort = socket.getLocalPort();
        }

        registry.add("tryon.storage.root", () -> tryonRoot.toString());
        registry.add("o4.runtime.cart-root", () -> cartRoot.toString());
        registry.add("o4.runtime.plaza-root", () -> plazaRoot.toString());
        registry.add("o4.runtime.rewards-root", () -> rewardsRoot.toString());
        registry.add("o4.logs-dir", () -> logsRoot.toString());
        registry.add("tryon.worker.base-url", () -> "http://127.0.0.1:" + closedWorkerPort);
        registry.add("tryon.worker.health-timeout-ms", () -> "300");
        registry.add("tryon.worker.autocrop-timeout-ms", () -> "500");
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
    void offlineWorkerDegradesGracefullyAndAllFallbackFlowsRemainOperational() throws Exception {
        // 1. /api/tryon/health returns HTTP 200 with available=false when :8091 is closed
        mockMvc.perform(get("/api/tryon/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(false))
                .andExpect(jsonPath("$.status").value("offline"));

        // 2. /api/tryon/items fails fast with 503 WORKER_UNAVAILABLE without polluting wardrobe
        byte[] whiteBorderPng = createWhiteBorderPng(120, 160);
        mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "offline-top.png", "image/png", whiteBorderPng))
                        .param("name", "离线拦截测试上衣")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("WORKER_UNAVAILABLE"));

        // Builtin female (11x11) & male (3x3) wardrobes remain available offline
        mockMvc.perform(get("/api/tryon/wardrobe").param("gender", "female"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customCount").value(0))
                .andExpect(jsonPath("$.tops.length()").value(11))
                .andExpect(jsonPath("$.bottoms.length()").value(11));

        mockMvc.perform(get("/api/tryon/wardrobe").param("gender", "male"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customCount").value(0))
                .andExpect(jsonPath("$.tops.length()").value(3))
                .andExpect(jsonPath("$.bottoms.length()").value(3));

        // 3. /api/cart/import with PNG automatically falls back to Java autocrop and returns 200
        MvcResult cartRes = mockMvc.perform(multipart("/api/cart/import")
                        .file(new MockMultipartFile("file", "dress.png", "image/png", whiteBorderPng))
                        .param("nameZh", "离线抠图连衣裙")
                        .param("gender", "female")
                        .param("slot", "bottom")
                        .param("priceUsd", "24.00")
                        .param("origPriceUsd", "36.00")
                        .param("colorHex", "#224466"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode cartItem = objectMapper.readTree(cartRes.getResponse().getContentAsString());
        assertEquals("CI201", cartItem.path("itemId").asString());
        assertEquals("java-fallback", cartItem.path("cropMode").asString());
        assertTrue(cartItem.path("cropped").asBoolean());
        assertEquals("/runtime-assets/cart/CI201.png", cartItem.path("thumbUrl").asString());

        MvcResult cartImgRes = mockMvc.perform(get("/runtime-assets/cart/CI201.png"))
                .andExpect(status().isOk())
                .andReturn();
        BufferedImage croppedImg = ImageIO.read(new ByteArrayInputStream(cartImgRes.getResponse().getContentAsByteArray()));
        assertNotNull(croppedImg);
        assertEquals(512, croppedImg.getWidth());
        assertEquals(512, croppedImg.getHeight());

        // 4. /api/outfit/analyze works offline for regular and hidden sets
        MvcResult analyzeRes = mockMvc.perform(post("/api/outfit/analyze")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gender\":\"male\",\"topId\":\"C018\",\"bottomId\":\"M002\"}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode analyzeJson = objectMapper.readTree(analyzeRes.getResponse().getContentAsString());
        assertEquals("HS_MALE_STAGE", analyzeJson.path("hiddenSet").path("setId").asString());
        assertEquals(3, analyzeJson.path("highlights").size());

        // 5. /api/plaza/posts GET & POST work offline (including C071 + C081 female items)
        mockMvc.perform(get("/api/plaza/posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(7));

        String plazaBody = objectMapper.writeValueAsString(Map.ofEntries(
                Map.entry("userId", "offline_user_1"),
                Map.entry("nickname", "离线搭配师"),
                Map.entry("gender", "female"),
                Map.entry("topId", "C071"),
                Map.entry("bottomId", "C081"),
                Map.entry("styleTitle", "雾灰阔腿通勤"),
                Map.entry("comment", "离线环境下广场投稿依旧丝滑可用。"),
                Map.entry("previewImageUrl", "assets/tryon/C071_C081.webp"),
                Map.entry("origTotalUsd", 62.98),
                Map.entry("promoTotalUsd", 45.98),
                Map.entry("guessGrade", "S")
        ));
        mockMvc.perform(post("/api/plaza/posts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(plazaBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.post.postId").value("P101"))
                .andExpect(jsonPath("$.firstPostBonusGranted").value(true));

        // 6. /api/referral/claim and /api/rewards/chances work offline
        mockMvc.perform(post("/api/referral/claim")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"inviterId\":\"offline_user_1\",\"visitorId\":\"offline_visitor_1\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.granted").value(true))
                .andExpect(jsonPath("$.inviterBonusTotal").value(2));

        mockMvc.perform(get("/api/rewards/chances").param("userId", "offline_user_1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.perUserDraws").value(3))
                .andExpect(jsonPath("$.bonusDraws").value(2))
                .andExpect(jsonPath("$.effectiveLimit").value(5))
                .andExpect(jsonPath("$.remainingChances").value(5));

        // 7. Static H5 pages and scripts serve HTTP 200
        for (String assetPath : List.of(
                "/index.html",
                "/play.html",
                "/plaza.html",
                "/js/mannequin.js",
                "/js/plaza-app.js"
        )) {
            mockMvc.perform(get(assetPath))
                    .andExpect(status().isOk());
        }
    }

    @Test
    void staticFrontendPlayMannequinAndPlazaCatalogContractsAreAligned() throws Exception {
        String playHtml = Files.readString(Path.of("src/main/resources/static/play.html"), StandardCharsets.UTF_8);
        assertTrue(playHtml.contains("id=\"btn-gender-male\""), "play.html must define #btn-gender-male");
        assertTrue(playHtml.contains("aria-label=\"切换男模\""), "play.html #btn-gender-male must have aria-label=\"切换男模\"");
        assertTrue(playHtml.contains("id=\"btn-gender-female\""), "play.html must define #btn-gender-female");
        assertTrue(playHtml.contains("aria-label=\"切换女模\""), "play.html #btn-gender-female must have aria-label=\"切换女模\"");

        String mannequinJs = Files.readString(Path.of("src/main/resources/static/js/mannequin.js"), StandardCharsets.UTF_8);
        assertTrue(mannequinJs.contains("真人男性试穿模特"), "mannequin.js must include male stage aria-label");
        assertTrue(mannequinJs.contains("真人女性试穿模特"), "mannequin.js must include female stage aria-label");
        assertTrue(mannequinJs.contains("男装试穿模特"), "mannequin.js must include male img alt");
        assertTrue(mannequinJs.contains("女装试穿模特"), "mannequin.js must include female img alt");
        assertTrue(mannequinJs.contains("setAttribute(\"aria-label\""),
                "mannequin.js must dynamically update tryonStageEl aria-label");

        String plazaAppJs = Files.readString(Path.of("src/main/resources/static/js/plaza-app.js"), StandardCharsets.UTF_8);
        int catalogStart = plazaAppJs.indexOf("var ITEM_CATALOG = {");
        int catalogEnd = plazaAppJs.indexOf("var GRADE_LABELS = {");
        assertTrue(catalogStart >= 0 && catalogEnd > catalogStart, "ITEM_CATALOG block must exist in plaza-app.js");
        String catalogBlock = plazaAppJs.substring(catalogStart, catalogEnd);

        Map<String, String> expectedFemaleTops = Map.ofEntries(
                Map.entry("C004", "墨绿缎面衬衫"),
                Map.entry("C008", "焦糖亮片派对上衣"),
                Map.entry("C003", "燕麦色针织开衫"),
                Map.entry("C071", "雾灰蕾丝系带开衫"),
                Map.entry("C072", "摩卡粗棒针开衫"),
                Map.entry("C073", "奶白绞花毛衣"),
                Map.entry("C074", "藏青刺绣卫衣"),
                Map.entry("C075", "奶白泡泡袖衬衫"),
                Map.entry("C091", "雾蓝珍珠蕾丝胸衣"),
                Map.entry("C111", "月白交领冰蓝披帛上衣"),
                Map.entry("C112", "冰蓝金边樱粉结马甲衬衫")
        );
        Map<String, String> expectedFemaleBottoms = Map.ofEntries(
                Map.entry("C002", "酒红高腰阔腿西装裤"),
                Map.entry("C006", "墨绿百褶半身长裙"),
                Map.entry("C062", "黑色高腰A字半身裙"),
                Map.entry("C081", "灰蓝垂感阔腿裤"),
                Map.entry("C082", "格纹斜裁拼接裙"),
                Map.entry("C083", "蓝灰细格蛋糕裙"),
                Map.entry("C084", "藏青格纹织带牛仔裤"),
                Map.entry("C085", "千鸟格百褶短裙"),
                Map.entry("C101", "雾蓝蕾丝六层蓬蓬裙"),
                Map.entry("C121", "藏青樱粉流苏百褶长裙"),
                Map.entry("C122", "冰蓝云纹金边荷叶半裙")
        );
        Map<String, String> expectedMaleItems = Map.of(
                "C013", "雾霾蓝牛津纺衬衫",
                "C014", "藏青连帽卫衣",
                "C018", "象牙白针织Polo衫",
                "M002", "酒红高腰西装裤（男款）",
                "C012", "藏青工装束脚裤",
                "C016", "焦糖直筒牛仔裤"
        );

        for (Map.Entry<String, String> e : expectedFemaleTops.entrySet()) {
            assertTrue(catalogBlock.contains("\"" + e.getKey() + "\"") && catalogBlock.contains("\"" + e.getValue() + "\""),
                    "plaza-app.js ITEM_CATALOG missing female top " + e.getKey() + " / " + e.getValue());
        }
        for (Map.Entry<String, String> e : expectedFemaleBottoms.entrySet()) {
            assertTrue(catalogBlock.contains("\"" + e.getKey() + "\"") && catalogBlock.contains("\"" + e.getValue() + "\""),
                    "plaza-app.js ITEM_CATALOG missing female bottom " + e.getKey() + " / " + e.getValue());
        }
        for (Map.Entry<String, String> e : expectedMaleItems.entrySet()) {
            assertTrue(catalogBlock.contains("\"" + e.getKey() + "\"") && catalogBlock.contains("\"" + e.getValue() + "\""),
                    "plaza-app.js ITEM_CATALOG missing male item " + e.getKey() + " / " + e.getValue());
        }
    }

    private static byte[] createWhiteBorderPng(int width, int height) throws IOException {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, width, height);
        g.setColor(new Color(40, 120, 190));
        g.fillRect(24, 30, Math.max(10, width - 48), Math.max(10, height - 60));
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(img, "png", out));
        return out.toByteArray();
    }
}
