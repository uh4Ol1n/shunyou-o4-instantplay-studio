// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd;

import com.o4.ootd.model.CartModels.CartItem;
import com.o4.ootd.model.CommunityApiException;
import com.o4.ootd.service.ActivityManagerService;
import com.o4.ootd.service.CartService;
import com.o4.ootd.service.DataCatalogService;
import com.o4.ootd.service.TryonPathValidator;
import com.o4.ootd.service.TryonWardrobeService;
import com.o4.ootd.service.TryonWorkerClient;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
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
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class CartAndOutfitAnalysisTests {

    @TempDir
    static Path tempRoot;

    private static Path currentTryonRoot;
    private static Path currentCartRoot;
    private static Path currentPlazaRoot;
    private static HttpServer mockWorker;
    private static final AtomicReference<String> autocropMode = new AtomicReference<>("ok");
    private static final AtomicReference<String> lastAutocropBody = new AtomicReference<>("");
    private static byte[] sampleWebpBytes;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws IOException {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        currentTryonRoot = tempRoot.resolve("tryon-cart-" + suffix);
        currentCartRoot = tempRoot.resolve("cart-cart-" + suffix);
        currentPlazaRoot = tempRoot.resolve("plaza-cart-" + suffix);
        Files.createDirectories(currentTryonRoot);
        Files.createDirectories(currentCartRoot);
        Files.createDirectories(currentPlazaRoot);
        if (sampleWebpBytes == null) {
            sampleWebpBytes = Files.readAllBytes(
                    Path.of("src/main/resources/static/assets/tryon/NONE_NONE.webp"));
        }
        if (mockWorker == null) {
            mockWorker = startMockWorker();
        }
        registry.add("tryon.storage.root", () -> currentTryonRoot.toString());
        registry.add("o4.runtime.cart-root", () -> currentCartRoot.toString());
        registry.add("o4.cart.seed-defaults", () -> "true");
        registry.add("o4.runtime.plaza-root", () -> currentPlazaRoot.toString());
        registry.add("tryon.worker.base-url", () -> "http://127.0.0.1:" + mockWorker.getAddress().getPort());
    }

    private static HttpServer startMockWorker() throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(Executors.newCachedThreadPool());
        server.createContext("/v1/health", exchange -> {
            byte[] body = ("{\"status\":\"ok\",\"provider\":\"mock\",\"gpu\":\"mock-cpu\","
                    + "\"readyGenders\":[\"female\",\"male\"]}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(body);
            }
        });
        server.createContext("/v1/garment/autocrop", exchange -> {
            byte[] reqBytes = exchange.getRequestBody().readAllBytes();
            lastAutocropBody.set(new String(reqBytes, StandardCharsets.ISO_8859_1));
            if ("fail503".equals(autocropMode.get())) {
                byte[] err = "{\"code\":\"WORKER_UNAVAILABLE\",\"message\":\"autocrop offline\"}"
                        .getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(503, err.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(err);
                }
                return;
            }
            exchange.getResponseHeaders().add("Content-Type", "image/webp");
            exchange.getResponseHeaders().add("X-Crop-Original-Box", "0,0,100,100");
            exchange.getResponseHeaders().add("X-Crop-Output-Size", "512x512");
            exchange.getResponseHeaders().add("X-Crop-Elapsed-Ms", "8");
            exchange.sendResponseHeaders(200, sampleWebpBytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(sampleWebpBytes);
            }
        });
        server.createContext("/v1/tryon/generate", exchange -> {
            exchange.getRequestBody().readAllBytes();
            exchange.getResponseHeaders().add("Content-Type", "image/webp");
            exchange.getResponseHeaders().add("X-Tryon-Provider", "mock");
            exchange.getResponseHeaders().add("X-Tryon-Elapsed-Ms", "7");
            exchange.sendResponseHeaders(200, sampleWebpBytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(sampleWebpBytes);
            }
        });
        server.start();
        return server;
    }

    @AfterAll
    static void tearDownServer() {
        if (mockWorker != null) {
            mockWorker.stop(0);
            mockWorker = null;
        }
    }

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private TryonPathValidator pathValidator;

    @Autowired
    private DataCatalogService dataCatalogService;

    @Autowired
    private TryonWardrobeService tryonWardrobeService;

    @Autowired
    private ActivityManagerService activityManagerService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build();
        autocropMode.set("ok");
        lastAutocropBody.set("");
    }

    @Test
    void cartItemsReturnFourEggsFourBuiltinsAndGenderFilter() throws Exception {
        MvcResult allRes = mockMvc.perform(get("/api/cart/items"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode all = objectMapper.readTree(allRes.getResponse().getContentAsString());
        assertEquals(30, all.path("maxItems").asInt());
        JsonNode items = all.path("items");
        assertEquals(12, items.size());
        assertEquals("EGG_F_COS_TOP", items.get(0).path("itemId").asString());
        assertEquals("EGG_F_COS_BOTTOM", items.get(1).path("itemId").asString());
        assertEquals("EGG_F_HERON_TOP", items.get(2).path("itemId").asString());
        assertEquals("EGG_F_HERON_BOTTOM", items.get(3).path("itemId").asString());
        assertEquals("EGG_F_LETTER_TOP", items.get(4).path("itemId").asString());
        assertEquals("EGG_F_LETTER_BOTTOM", items.get(5).path("itemId").asString());
        assertEquals("EGG_M_STAGE_TOP", items.get(6).path("itemId").asString());
        assertEquals("EGG_M_STAGE_BOTTOM", items.get(7).path("itemId").asString());
        assertEquals("C004", items.get(8).path("itemId").asString());
        assertEquals("C002", items.get(9).path("itemId").asString());
        assertEquals("C013", items.get(10).path("itemId").asString());
        assertEquals("C016", items.get(11).path("itemId").asString());

        JsonNode eggFemaleTop = items.get(0);
        assertTrue(eggFemaleTop.has("isEasterEgg"));
        assertTrue(eggFemaleTop.path("isEasterEgg").asBoolean());
        assertEquals("雾蓝珍珠蕾丝胸衣", eggFemaleTop.path("nameZh").asString());
        assertEquals("female", eggFemaleTop.path("gender").asString());
        assertEquals("top", eggFemaleTop.path("slot").asString());
        assertEquals(29.99, eggFemaleTop.path("priceUsd").asDouble(), 0.0001);
        assertEquals(42.99, eggFemaleTop.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals("#738CA3", eggFemaleTop.path("colorHex").asString());
        assertEquals("assets/tryon/thumbs/C091.webp", eggFemaleTop.path("thumbUrl").asString());
        assertEquals("雾蓝瓷偶 · 珍珠茶会", eggFemaleTop.path("eggTag").asString());
        assertFalse(eggFemaleTop.path("cropped").asBoolean());
        assertFalse(eggFemaleTop.path("custom").asBoolean());
        assertEquals("egg", eggFemaleTop.path("source").asString());
        assertEquals("C091", eggFemaleTop.path("equipTopId").asString());
        assertEquals("C101", eggFemaleTop.path("equipBottomId").asString());
        assertTrue(eggFemaleTop.path("cropMode").isNull());

        JsonNode eggFemaleBottom = items.get(1);
        assertEquals("雾蓝蕾丝六层蓬蓬裙", eggFemaleBottom.path("nameZh").asString());
        assertEquals("#7A93AA", eggFemaleBottom.path("colorHex").asString());
        assertEquals(48.99, eggFemaleBottom.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals(34.99, eggFemaleBottom.path("priceUsd").asDouble(), 0.0001);
        assertEquals("assets/tryon/thumbs/C101.webp", eggFemaleBottom.path("thumbUrl").asString());
        assertEquals("雾蓝瓷偶 · 珍珠茶会", eggFemaleBottom.path("eggTag").asString());
        assertEquals("C091", eggFemaleBottom.path("equipTopId").asString());
        assertEquals("C101", eggFemaleBottom.path("equipBottomId").asString());

        JsonNode eggMaleTop = items.get(6);
        assertEquals("舞台内搭黑色圆领卫衣", eggMaleTop.path("nameZh").asString());
        assertEquals("#22252A", eggMaleTop.path("colorHex").asString());
        assertEquals(34.99, eggMaleTop.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals(26.99, eggMaleTop.path("priceUsd").asDouble(), 0.0001);
        assertEquals("assets/tryon-male/thumbs/T007.webp", eggMaleTop.path("thumbUrl").asString());
        assertEquals("潮酷复古背带裤 · 练习生限定", eggMaleTop.path("eggTag").asString());
        assertEquals("T007", eggMaleTop.path("equipTopId").asString());
        assertEquals("K008", eggMaleTop.path("equipBottomId").asString());

        JsonNode eggMaleBottom = items.get(7);
        assertEquals("烟灰白背带西裤 · 练习生限定", eggMaleBottom.path("nameZh").asString());
        assertEquals("#6E7075", eggMaleBottom.path("colorHex").asString());
        assertEquals(29.99, eggMaleBottom.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals(22.99, eggMaleBottom.path("priceUsd").asDouble(), 0.0001);
        assertEquals("assets/tryon-male/thumbs/K008.webp", eggMaleBottom.path("thumbUrl").asString());
        assertEquals("潮酷复古背带裤 · 练习生限定", eggMaleBottom.path("eggTag").asString());

        JsonNode builtinC004 = items.get(8);
        assertFalse(builtinC004.path("isEasterEgg").asBoolean());
        assertEquals("builtin", builtinC004.path("source").asString());
        assertEquals("墨绿缎面衬衫", builtinC004.path("nameZh").asString());
        assertEquals(23.99, builtinC004.path("priceUsd").asDouble(), 0.0001);
        assertEquals(28.99, builtinC004.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals("#1F5C4A", builtinC004.path("colorHex").asString());
        assertEquals("assets/tryon/thumbs/C004.webp", builtinC004.path("thumbUrl").asString());
        assertTrue(builtinC004.path("eggTag").isNull());
        assertTrue(builtinC004.path("equipTopId").isNull());
        assertTrue(builtinC004.path("equipBottomId").isNull());
        assertTrue(builtinC004.path("cropMode").isNull());
        assertFalse(builtinC004.path("custom").asBoolean());
        assertFalse(builtinC004.path("cropped").asBoolean());

        // gender filter
        MvcResult femaleRes = mockMvc.perform(get("/api/cart/items").param("gender", "female"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode femaleItems = objectMapper.readTree(femaleRes.getResponse().getContentAsString()).path("items");
        assertEquals(8, femaleItems.size());
        assertEquals("EGG_F_COS_TOP", femaleItems.get(0).path("itemId").asString());
        assertEquals("EGG_F_COS_BOTTOM", femaleItems.get(1).path("itemId").asString());
        assertEquals("EGG_F_HERON_TOP", femaleItems.get(2).path("itemId").asString());
        assertEquals("EGG_F_HERON_BOTTOM", femaleItems.get(3).path("itemId").asString());
        assertEquals("EGG_F_LETTER_TOP", femaleItems.get(4).path("itemId").asString());
        assertEquals("EGG_F_LETTER_BOTTOM", femaleItems.get(5).path("itemId").asString());
        assertEquals("C004", femaleItems.get(6).path("itemId").asString());
        assertEquals("C002", femaleItems.get(7).path("itemId").asString());

        MvcResult maleRes = mockMvc.perform(get("/api/cart/items").param("gender", "male"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode maleItems = objectMapper.readTree(maleRes.getResponse().getContentAsString()).path("items");
        assertEquals(4, maleItems.size());
        assertEquals("EGG_M_STAGE_TOP", maleItems.get(0).path("itemId").asString());
        assertEquals("EGG_M_STAGE_BOTTOM", maleItems.get(1).path("itemId").asString());
        assertEquals("C013", maleItems.get(2).path("itemId").asString());
        assertEquals("C016", maleItems.get(3).path("itemId").asString());

        mockMvc.perform(get("/api/cart/items").param("gender", "other"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_GENDER"))
                .andExpect(jsonPath("$.message").isString());
    }

    @Test
    void importUsesWorkerAutocropAndValidationUsesCommunityFlatErrors() throws Exception {
        byte[] png = createImageBytes("png", 32, 32);

        MvcResult res = mockMvc.perform(multipart("/api/cart/import")
                        .file(new MockMultipartFile("file", "shirt.png", "image/png", png))
                        .param("nameZh", "自定义印花衬衫")
                        .param("gender", "female")
                        .param("slot", "top")
                        .param("priceUsd", "35.50")
                        .param("origPriceUsd", "50.00")
                        .param("colorHex", "#123456"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode item = objectMapper.readTree(res.getResponse().getContentAsString());
        assertEquals("CI201", item.path("itemId").asString());
        assertEquals("自定义印花衬衫", item.path("nameZh").asString());
        assertEquals("female", item.path("gender").asString());
        assertEquals("top", item.path("slot").asString());
        assertEquals(35.5, item.path("priceUsd").asDouble(), 0.0001);
        assertEquals(50.0, item.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals("#123456", item.path("colorHex").asString());
        assertEquals("/runtime-assets/cart/CI201.webp", item.path("thumbUrl").asString());
        assertFalse(item.path("isEasterEgg").asBoolean());
        assertTrue(item.path("eggTag").isNull());
        assertTrue(item.path("cropped").asBoolean());
        assertTrue(item.path("custom").asBoolean());
        assertEquals("import", item.path("source").asString());
        assertTrue(item.path("equipTopId").isNull());
        assertTrue(item.path("equipBottomId").isNull());
        assertEquals("worker", item.path("cropMode").asString());

        String captured = lastAutocropBody.get();
        assertTrue(captured.contains("name=\"file\""), "autocrop multipart must contain file part");
        assertTrue(captured.contains("filename=\"crop.png\""), "autocrop filename must be crop+extension");
        assertTrue(captured.contains("name=\"padding_ratio\""), "autocrop must send padding_ratio");
        assertTrue(captured.contains("0.06"), "autocrop padding_ratio default must be 0.06");
        assertTrue(captured.contains("name=\"target_size\""), "autocrop must send target_size");
        assertTrue(captured.contains("512"), "autocrop target_size default must be 512");

        // Runtime cart asset served over HTTP
        MvcResult assetRes = mockMvc.perform(get("/runtime-assets/cart/CI201.webp"))
                .andExpect(status().isOk())
                .andReturn();
        assertArrayEquals(sampleWebpBytes, assetRes.getResponse().getContentAsByteArray());

        // Appended after builtins/eggs in listing
        MvcResult femaleRes = mockMvc.perform(get("/api/cart/items").param("gender", "female"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode femaleItems = objectMapper.readTree(femaleRes.getResponse().getContentAsString()).path("items");
        assertEquals(9, femaleItems.size());
        assertEquals("CI201", femaleItems.get(8).path("itemId").asString());
        assertEquals("worker", femaleItems.get(8).path("cropMode").asString());

        Path metaFile = currentCartRoot.resolve("cart-meta.json");
        assertTrue(Files.isRegularFile(metaFile));
        String metaJson = Files.readString(metaFile, StandardCharsets.UTF_8);
        assertTrue(metaJson.contains("CI201"));
        assertTrue(metaJson.contains("nextSequence"));

        // Validation errors are flat {"code","message"} via CommunityExceptionHandler
        mockMvc.perform(multipart("/api/cart/import")
                        .file(new MockMultipartFile("file", "bad.png", "image/png",
                                "not-an-image".getBytes(StandardCharsets.UTF_8)))
                        .param("nameZh", "坏图")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_IMAGE"))
                .andExpect(jsonPath("$.message").isString());

        mockMvc.perform(multipart("/api/cart/import")
                        .file(new MockMultipartFile("file", "ok.png", "image/png", png))
                        .param("nameZh", "   ")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"))
                .andExpect(jsonPath("$.message").isString());

        mockMvc.perform(multipart("/api/cart/import")
                        .file(new MockMultipartFile("file", "ok.png", "image/png", png))
                        .param("nameZh", "价格倒挂")
                        .param("gender", "female")
                        .param("slot", "top")
                        .param("origPriceUsd", "20")
                        .param("priceUsd", "30"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PRICE"))
                .andExpect(jsonPath("$.message").isString());

        mockMvc.perform(multipart("/api/cart/import")
                        .param("nameZh", "缺文件")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_IMAGE"));

        mockMvc.perform(multipart("/api/cart/import")
                        .file(new MockMultipartFile("file", "ok.png", "image/png", png))
                        .param("nameZh", "非法性别")
                        .param("gender", "other")
                        .param("slot", "top"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_GENDER"));

        // Existing controllers remain untouched by CommunityExceptionHandler
        mockMvc.perform(post("/api/draw").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("bad_request"))
                .andExpect(jsonPath("$.code").doesNotExist());
    }

    @Test
    void importFallsBackToJavaCropWhenWorkerUnavailable() throws Exception {
        autocropMode.set("fail503");
        byte[] png = createWhiteBorderPng(120, 160);

        MvcResult res = mockMvc.perform(multipart("/api/cart/import")
                        .file(new MockMultipartFile("file", "dress.png", "image/png", png))
                        .param("nameZh", "离线裁图连衣裙")
                        .param("gender", "female")
                        .param("slot", "bottom")
                        .param("priceUsd", "20.00")
                        .param("origPriceUsd", "30.00")
                        .param("colorHex", "#AABBCC"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode item = objectMapper.readTree(res.getResponse().getContentAsString());
        assertEquals("CI201", item.path("itemId").asString());
        assertEquals("java-fallback", item.path("cropMode").asString());
        assertEquals("/runtime-assets/cart/CI201.png", item.path("thumbUrl").asString());
        assertTrue(item.path("cropped").asBoolean());
        assertTrue(item.path("custom").asBoolean());
        assertEquals("import", item.path("source").asString());

        assertTrue(Files.isRegularFile(currentCartRoot.resolve("CI201.png")));
        assertFalse(Files.exists(currentCartRoot.resolve("CI201.webp")));

        MvcResult assetRes = mockMvc.perform(get("/runtime-assets/cart/CI201.png"))
                .andExpect(status().isOk())
                .andReturn();
        byte[] pngBytes = assetRes.getResponse().getContentAsByteArray();
        BufferedImage output = ImageIO.read(new ByteArrayInputStream(pngBytes));
        assertNotNull(output, "Java fallback output must be decodable PNG");
        assertEquals(512, output.getWidth());
        assertEquals(512, output.getHeight());
        assertEquals(0, output.getRGB(0, 0), "Transparent corner must have alpha=0 and zero RGB");
        assertEquals(0, (output.getRGB(511, 511) >>> 24) & 0xFF);
        assertTrue(((output.getRGB(256, 256) >>> 24) & 0xFF) > 0, "Foreground must be preserved");

        int minX = 512;
        int maxX = -1;
        int minY = 512;
        int maxY = -1;
        for (int y = 0; y < 512; y++) {
            for (int x = 0; x < 512; x++) {
                int alpha = (output.getRGB(x, y) >>> 24) & 0xFF;
                if (alpha > 10) {
                    if (x < minX) {
                        minX = x;
                    }
                    if (x > maxX) {
                        maxX = x;
                    }
                    if (y < minY) {
                        minY = y;
                    }
                    if (y > maxY) {
                        maxY = y;
                    }
                }
            }
        }
        int foregroundWidth = maxX - minX + 1;
        int foregroundHeight = maxY - minY + 1;
        // Original foreground is 60x80 (3:4) and must be aspect-preserved inside 512x512
        assertTrue(foregroundWidth >= 360 && foregroundWidth <= 400,
                "Expected scaled foreground width ~384, got " + foregroundWidth);
        assertTrue(foregroundHeight >= 505 && foregroundHeight <= 512,
                "Expected scaled foreground height ~512, got " + foregroundHeight);
        assertTrue(minX >= 50 && maxX <= 460);
    }

    @Test
    void importFallsBackWhenWorkerConnectionRefusedAndEnforcesImportLimit() throws Exception {
        int closedPort;
        try (ServerSocket socket = new ServerSocket(0)) {
            closedPort = socket.getLocalPort();
        }
        TryonWorkerClient offlineClient = new TryonWorkerClient(
                "http://127.0.0.1:" + closedPort, 300L, 1500L, objectMapper);
        Path isolatedCartRoot = tempRoot.resolve("cart-offline-" + UUID.randomUUID().toString().substring(0, 8));
        CartService service = new CartService(
                isolatedCartRoot.toString(), 1,
                pathValidator, offlineClient, dataCatalogService, tryonWardrobeService,
                activityManagerService, objectMapper);
        service.init();

        byte[] png = createWhiteBorderPng(80, 100);
        CartItem item = service.importItem(
                new MockMultipartFile("file", "offline.png", "image/png", png),
                "连接拒绝降级上衣", "female", "top", "#112233", "35.00", "25.00");
        assertEquals("CI201", item.itemId());
        assertEquals("java-fallback", item.cropMode());
        assertEquals("/runtime-assets/cart/CI201.png", item.thumbUrl());
        assertTrue(Files.isRegularFile(isolatedCartRoot.resolve("CI201.png")));
        BufferedImage decoded = ImageIO.read(
                new ByteArrayInputStream(Files.readAllBytes(isolatedCartRoot.resolve("CI201.png"))));
        assertNotNull(decoded);
        assertEquals(512, decoded.getWidth());
        assertEquals(512, decoded.getHeight());

        CommunityApiException limitEx = assertThrows(CommunityApiException.class, () -> service.importItem(
                new MockMultipartFile("file", "second.png", "image/png", png),
                "超限导入下装", "female", "bottom", null, null, null));
        assertEquals(HttpStatus.CONFLICT, limitEx.getStatus());
        assertEquals("CART_LIMIT_EXCEEDED", limitEx.getCode());
    }

    @Test
    void checkoutMockCalculatesCouponsAndPersistsOrderLog() throws Exception {
        // T2_COUPON_15: value 15, min_spend 49; promo 23.99 + 22.99 + 17.99 = 64.97
        JsonNode res = postJson("/api/cart/checkout-mock",
                "{\"userId\":\"u1\",\"items\":[{\"itemId\":\"C004\"},{\"itemId\":\"C002\",\"qty\":1},"
                        + "{\"itemId\":\"C013\"}],\"appliedCouponId\":\"T2_COUPON_15\"}");
        assertEquals(82.97, res.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(64.97, res.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(15.0, res.path("couponSavedUsd").asDouble(), 0.0001);
        assertEquals(49.97, res.path("finalPayUsd").asDouble(), 0.0001);
        assertEquals(39.8, res.path("savedPct").asDouble(), 0.0001);
        assertEquals(3, res.path("itemCount").asInt());
        assertTrue(res.path("couponNote").asString().contains("满 49 可用"));
        assertTrue(res.path("couponNote").asString().contains("15"));
        String orderNo = res.path("orderNo").asString();
        assertTrue(orderNo.matches("^MOCK\\d{18}$"), "Unexpected orderNo: " + orderNo);

        Path ordersFile = currentCartRoot.resolve("orders.jsonl");
        assertTrue(Files.isRegularFile(ordersFile));
        var orderLines = Files.readAllLines(ordersFile, StandardCharsets.UTF_8);
        assertEquals(1, orderLines.size());
        JsonNode logged = objectMapper.readTree(orderLines.get(0));
        assertEquals(orderNo, logged.path("orderNo").asString());
        assertEquals("u1", logged.path("userId").asString());
        assertEquals("T2_COUPON_15", logged.path("appliedCouponId").asString());

        // T1_COUPON_50 below threshold (promo 46.98 < 99) -> 0 saved + threshold note
        JsonNode belowThreshold = postJson("/api/cart/checkout-mock",
                "{\"userId\":\"u2\",\"items\":[{\"itemId\":\"C004\"},{\"itemId\":\"C002\"}],"
                        + "\"appliedCouponId\":\"T1_COUPON_50\"}");
        assertEquals(58.98, belowThreshold.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(46.98, belowThreshold.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(0.0, belowThreshold.path("couponSavedUsd").asDouble(), 0.0001);
        assertEquals(46.98, belowThreshold.path("finalPayUsd").asDouble(), 0.0001);
        assertEquals(20.3, belowThreshold.path("savedPct").asDouble(), 0.0001);
        assertTrue(belowThreshold.path("couponNote").asString().contains("未达门槛"));
        assertTrue(belowThreshold.path("couponNote").asString().contains("99"));

        // T3_FREESHIP is not a coupon reward -> 0 saved, null note
        JsonNode nonCoupon = postJson("/api/cart/checkout-mock",
                "{\"userId\":\"u2\",\"items\":[{\"itemId\":\"C004\"}],\"appliedCouponId\":\"T3_FREESHIP\"}");
        assertEquals(0.0, nonCoupon.path("couponSavedUsd").asDouble(), 0.0001);
        assertEquals(23.99, nonCoupon.path("finalPayUsd").asDouble(), 0.0001);
        assertTrue(nonCoupon.path("couponNote").isNull());

        // Egg items settle at single-item price; no coupon -> null note
        JsonNode eggCheckout = postJson("/api/cart/checkout-mock",
                "{\"userId\":\"u3\",\"items\":[{\"itemId\":\"EGG_M_STAGE_BOTTOM\",\"qty\":2}]}");
        assertEquals(59.98, eggCheckout.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(45.98, eggCheckout.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(0.0, eggCheckout.path("couponSavedUsd").asDouble(), 0.0001);
        assertEquals(45.98, eggCheckout.path("finalPayUsd").asDouble(), 0.0001);
        assertEquals(2, eggCheckout.path("itemCount").asInt());
        assertTrue(eggCheckout.path("couponNote").isNull());

        // Unknown coupon id -> 0 saved, null note
        JsonNode unknownCoupon = postJson("/api/cart/checkout-mock",
                "{\"userId\":\"u4\",\"items\":[{\"itemId\":\"C016\"}],\"appliedCouponId\":\"NO_SUCH_COUPON\"}");
        assertEquals(0.0, unknownCoupon.path("couponSavedUsd").asDouble(), 0.0001);
        assertTrue(unknownCoupon.path("couponNote").isNull());

        // Two more successful orders appended -> orders.jsonl now has 5 lines
        assertEquals(5, Files.readAllLines(ordersFile, StandardCharsets.UTF_8).size());

        // Unknown item -> 404 ITEM_NOT_FOUND
        mockMvc.perform(post("/api/cart/checkout-mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":\"u5\",\"items\":[{\"itemId\":\"NO_SUCH_ITEM\"}]}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"))
                .andExpect(jsonPath("$.message").isString());

        // Validation: qty range, empty items, >20 lines
        mockMvc.perform(post("/api/cart/checkout-mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":\"u6\",\"items\":[{\"itemId\":\"C004\",\"qty\":0}]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
        mockMvc.perform(post("/api/cart/checkout-mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":\"u6\",\"items\":[{\"itemId\":\"C004\",\"qty\":10}]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
        mockMvc.perform(post("/api/cart/checkout-mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":\"u6\",\"items\":[]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));

        StringBuilder tooMany = new StringBuilder("{\"userId\":\"u6\",\"items\":[");
        for (int i = 0; i < 51; i++) {
            if (i > 0) {
                tooMany.append(',');
            }
            tooMany.append("{\"itemId\":\"C004\"}");
        }
        tooMany.append("]}");
        mockMvc.perform(post("/api/cart/checkout-mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(tooMany.toString()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
    }

    @Test
    void outfitAnalyzeScoresHighlightsHiddenOverrideAndCustomNonTrigger() throws Exception {
        // 1. Regular combination: deterministic scores in 70..99, 3 highlights, style title
        JsonNode female = analyzeJson("{\"gender\":\"female\",\"topId\":\"C004\",\"bottomId\":\"C002\"}");
        assertScoreInRange(female.path("colorScore"));
        assertScoreInRange(female.path("slimmingScore"));
        assertScoreInRange(female.path("sceneScore"));
        assertEquals("派对吸睛焦点", female.path("styleTitle").asString());
        assertEquals(3, female.path("highlights").size());
        String h0 = female.path("highlights").get(0).asString();
        String h1 = female.path("highlights").get(1).asString();
        String h2 = female.path("highlights").get(2).asString();
        assertFalse(h0.isBlank());
        assertFalse(h1.isBlank());
        assertFalse(h2.isBlank());
        assertTrue(h0.contains("墨绿缎面衬衫") && h0.contains("酒红高腰阔腿西装裤"));
        assertTrue(h1.contains("墨绿缎面衬衫") && h1.contains("酒红高腰阔腿西装裤"));
        assertTrue(h1.contains("高腰剪裁"));
        assertTrue(h2.contains("墨绿缎面衬衫") && h2.contains("酒红高腰阔腿西装裤"));
        assertEquals(58.98, female.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(46.98, female.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(12.0, female.path("savedUsd").asDouble(), 0.0001);
        assertTrue(female.path("hiddenSet").isNull());
        assertTrue(female.path("buyReason").asString().contains("派对吸睛焦点"));

        JsonNode femaleRepeat = analyzeJson("{\"gender\":\"female\",\"topId\":\"C004\",\"bottomId\":\"C002\"}");
        assertEquals(female.path("colorScore").asInt(), femaleRepeat.path("colorScore").asInt());
        assertEquals(female.path("slimmingScore").asInt(), femaleRepeat.path("slimmingScore").asInt());
        assertEquals(female.path("sceneScore").asInt(), femaleRepeat.path("sceneScore").asInt());
        assertEquals(female.path("styleTitle").asString(), femaleRepeat.path("styleTitle").asString());
        assertEquals(female.path("highlights").toString(), femaleRepeat.path("highlights").toString());

        // 2. Hidden male set T007 + K008 (forged unlockedHiddenSetId must not matter)
        JsonNode maleHidden = analyzeJson(
                "{\"gender\":\"male\",\"topId\":\"T007\",\"bottomId\":\"K008\","
                        + "\"unlockedHiddenSetId\":\"FORGED_ID\"}");
        assertScoreInRange(maleHidden.path("colorScore"));
        assertScoreInRange(maleHidden.path("slimmingScore"));
        assertScoreInRange(maleHidden.path("sceneScore"));
        assertEquals("🌟 隐藏限定 · 舞台王牌", maleHidden.path("styleTitle").asString());
        JsonNode maleHiddenSet = maleHidden.path("hiddenSet");
        assertFalse(maleHiddenSet.isNull());
        assertEquals("HS_MALE_STAGE", maleHiddenSet.path("setId").asString());
        assertEquals("练习生舞台 · 全能偶像", maleHiddenSet.path("setTitle").asString());
        assertEquals("✨ 隐藏限定", maleHiddenSet.path("plazaBadgeText").asString());
        assertEquals("雾感烟灰蓬松中分微卷发配极简银耳骨夹", maleHiddenSet.path("hairDesc").asString());
        assertEquals("黑色质感亮面皮质乐福鞋配黑袜", maleHiddenSet.path("shoesDesc").asString());
        assertEquals("黑高领银吊牌配烟灰纯白背带西裤聚光定格", maleHiddenSet.path("poseDesc").asString());
        assertEquals("assets/tryon-male/T007_K008.webp",
                maleHiddenSet.path("transformImageUrl").asString());
        assertEquals(3, maleHidden.path("highlights").size());
        assertEquals("黑色圆领卫衣与烟灰白背带西裤触发隐藏羁绊，造型师已为您换上烟灰蓬松中分、高领银吊牌、亮面黑皮乐福鞋与舞台聚光特效，瞬间开启全能偶像主场！",
                maleHidden.path("highlights").get(0).asString());
        assertTrue(maleHidden.path("highlights").get(1).asString().contains("黑色圆领卫衣"));
        assertTrue(maleHidden.path("highlights").get(1).asString().contains("烟灰白背带西裤"));
        assertFalse(maleHidden.path("highlights").get(2).asString().isBlank());
        assertEquals(64.98, maleHidden.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(49.98, maleHidden.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(15.0, maleHidden.path("savedUsd").asDouble(), 0.0001);

        // 3. Hidden female set C091 + C101
        JsonNode femaleHidden = analyzeJson("{\"gender\":\"female\",\"topId\":\"C091\",\"bottomId\":\"C101\"}");
        assertEquals("🌟 隐藏限定 · 雾蓝瓷偶", femaleHidden.path("styleTitle").asString());
        assertEquals("HS_FEMALE_COS", femaleHidden.path("hiddenSet").path("setId").asString());
        assertEquals("雾蓝瓷偶 · 珍珠茶会", femaleHidden.path("hiddenSet").path("setTitle").asString());
        assertEquals(3, femaleHidden.path("highlights").size());
        assertEquals("雾蓝珍珠蕾丝胸衣与六层蕾丝蓬蓬裙触发隐藏羁绊，造型师为您换上瓷偶茶会发型、玛丽珍鞋与轻旋 Pose！",
                femaleHidden.path("highlights").get(0).asString());
        assertEquals(91.98, femaleHidden.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(64.98, femaleHidden.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(27.0, femaleHidden.path("savedUsd").asDouble(), 0.0001);

        // 3b. Hidden female sets C111 + C121 (Heron) & C112 + C122 (Letter)
        JsonNode heronHidden = analyzeJson("{\"gender\":\"female\",\"topId\":\"C111\",\"bottomId\":\"C121\"}");
        assertEquals("HS_FEMALE_HERON", heronHidden.path("hiddenSet").path("setId").asString());
        assertEquals("霜雪白鹭 · 绯樱雅舞", heronHidden.path("hiddenSet").path("setTitle").asString());
        assertEquals("🌟 隐藏限定 · 霜雪白鹭", heronHidden.path("styleTitle").asString());

        JsonNode letterHidden = analyzeJson("{\"gender\":\"female\",\"topId\":\"C112\",\"bottomId\":\"C122\"}");
        assertEquals("HS_FEMALE_LETTER", letterHidden.path("hiddenSet").path("setId").asString());
        assertEquals("花时来信 · 晴樱漫旅", letterHidden.path("hiddenSet").path("setTitle").asString());
        assertEquals("🌟 隐藏限定 · 花时来信", letterHidden.path("styleTitle").asString());

        // 4. Custom uploaded item must never trigger hidden set even if unlockedHiddenSetId is forged
        byte[] png = createImageBytes("png", 24, 24);
        MvcResult uploadRes = mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "custom.png", "image/png", png))
                        .param("name", "自定义丝绒上衣")
                        .param("gender", "female")
                        .param("slot", "top")
                        .param("colorHex", "#334455")
                        .param("origPriceUsd", "45.00")
                        .param("priceUsd", "30.00"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode uploaded = objectMapper.readTree(uploadRes.getResponse().getContentAsString());
        String customId = uploaded.path("itemId").asString();
        assertEquals("U101", customId);
        assertEquals("COMPLETED", awaitTaskTerminal(uploaded.path("taskId").asString(), 5000));

        JsonNode customAnalysis = analyzeJson(
                "{\"gender\":\"female\",\"topId\":\"U101\",\"bottomId\":\"C062\","
                        + "\"unlockedHiddenSetId\":\"HS_FEMALE_COS\"}");
        assertTrue(customAnalysis.path("hiddenSet").isNull());
        assertEquals("百搭氛围感穿搭", customAnalysis.path("styleTitle").asString());
        assertEquals(3, customAnalysis.path("highlights").size());
        assertTrue(customAnalysis.path("highlights").get(0).asString().contains("自定义丝绒上衣"));
        assertTrue(customAnalysis.path("highlights").get(1).asString().contains("自定义丝绒上衣"));
        assertTrue(customAnalysis.path("highlights").get(1).asString().contains("黑色高腰A字半身裙"));
        assertScoreInRange(customAnalysis.path("colorScore"));
        assertScoreInRange(customAnalysis.path("slimmingScore"));
        assertScoreInRange(customAnalysis.path("sceneScore"));

        // Wardrobe custom item resolves in checkout at its uploaded single-item price
        JsonNode customCheckout = postJson("/api/cart/checkout-mock",
                "{\"userId\":\"u9\",\"items\":[{\"itemId\":\"U101\"}]}");
        assertEquals(45.0, customCheckout.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(30.0, customCheckout.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(30.0, customCheckout.path("finalPayUsd").asDouble(), 0.0001);

        // 5. Invalid params -> 400 INVALID_PARAM flat JSON
        mockMvc.perform(post("/api/outfit/analyze")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gender\":\"female\",\"bottomId\":\"C002\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"))
                .andExpect(jsonPath("$.message").isString());
        mockMvc.perform(post("/api/outfit/analyze")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gender\":\"female\",\"topId\":\"NOPE\",\"bottomId\":\"C002\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
        mockMvc.perform(post("/api/outfit/analyze")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gender\":\"male\",\"topId\":\"C018\",\"bottomId\":\"NOPE\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
        mockMvc.perform(post("/api/outfit/analyze")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gender\":\"other\",\"topId\":\"C004\",\"bottomId\":\"C002\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
        mockMvc.perform(post("/api/outfit/analyze")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
    }

    private JsonNode analyzeJson(String body) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/outfit/analyze")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    private JsonNode postJson(String url, String body) throws Exception {
        MvcResult res = mockMvc.perform(post(url)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    private String awaitTaskTerminal(String taskId, long timeoutMs) throws Exception {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            MvcResult res = mockMvc.perform(get("/api/tryon/tasks/" + taskId))
                    .andExpect(status().isOk())
                    .andReturn();
            JsonNode view = objectMapper.readTree(res.getResponse().getContentAsString());
            String status = view.path("status").asString();
            if ("COMPLETED".equals(status) || "FAILED".equals(status) || "CANCELLED".equals(status)) {
                return status;
            }
            Thread.sleep(25L);
        }
        fail("Timed out waiting for tryon task " + taskId);
        return "TIMEOUT";
    }

    private static void assertScoreInRange(JsonNode scoreNode) {
        assertTrue(scoreNode.isInt() || scoreNode.isIntegralNumber(), "Score must be an integer: " + scoreNode);
        int score = scoreNode.asInt();
        assertTrue(score >= 70 && score <= 99, "Score out of 70..99 range: " + score);
    }

    private static byte[] createImageBytes(String format, int width, int height) throws IOException {
        BufferedImage img = new BufferedImage(width, height,
                "png".equals(format) ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(new Color(120, 90, 160));
        g.fillRect(0, 0, width, height);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(img, format, out));
        return out.toByteArray();
    }

    private static byte[] createWhiteBorderPng(int width, int height) throws IOException {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, width, height);
        g.setColor(new Color(200, 40, 60));
        g.fillRect(30, 40, 60, 80);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(img, "png", out));
        return out.toByteArray();
    }
}
