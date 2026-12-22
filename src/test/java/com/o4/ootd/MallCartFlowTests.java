// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd;

import com.o4.ootd.model.CartModels.CartItem;
import com.o4.ootd.model.CartModels.CartItemsResponse;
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
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class MallCartFlowTests {

    @TempDir
    static Path tempRoot;

    private static Path currentTryonRoot;
    private static Path currentCartRoot;
    private static Path currentPlazaRoot;
    private static HttpServer mockWorker;
    private static byte[] sampleWebpBytes;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws IOException {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        currentTryonRoot = tempRoot.resolve("tryon-mall-" + suffix);
        currentCartRoot = tempRoot.resolve("cart-mall-" + suffix);
        currentPlazaRoot = tempRoot.resolve("plaza-mall-" + suffix);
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
            exchange.getRequestBody().readAllBytes();
            exchange.getResponseHeaders().add("Content-Type", "image/webp");
            exchange.getResponseHeaders().add("X-Crop-Original-Box", "0,0,100,100");
            exchange.getResponseHeaders().add("X-Crop-Output-Size", "512x512");
            exchange.getResponseHeaders().add("X-Crop-Elapsed-Ms", "5");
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
    private TryonWorkerClient tryonWorkerClient;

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
    }

    @Test
    void addMallItemIsIdempotentAndRejectsInvalidAndUnknown() throws Exception {
        JsonNode c008 = addItem("C008");
        assertEquals("C008", c008.path("itemId").asString());
        assertEquals("焦糖亮片派对上衣", c008.path("nameZh").asString());
        assertEquals("female", c008.path("gender").asString());
        assertEquals("top", c008.path("slot").asString());
        assertEquals(16.99, c008.path("priceUsd").asDouble(), 0.0001);
        assertEquals(22.99, c008.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals("#C67D3B", c008.path("colorHex").asString());
        assertEquals("assets/tryon/thumbs/C008.webp", c008.path("thumbUrl").asString());
        assertFalse(c008.path("isEasterEgg").asBoolean());
        assertTrue(c008.path("eggTag").isNull());
        assertFalse(c008.path("cropped").asBoolean());
        assertFalse(c008.path("custom").asBoolean());
        assertEquals("mall", c008.path("source").asString());
        assertTrue(c008.path("equipTopId").isNull());
        assertTrue(c008.path("equipBottomId").isNull());
        assertTrue(c008.path("cropMode").isNull());
        assertTrue(c008.path("addedAt").isIntegralNumber());
        long addedAt = c008.path("addedAt").asLong();
        assertTrue(addedAt > 0);

        // Idempotent repeat: same addedAt, only one addedItems entry
        JsonNode c008Again = addItem("C008");
        assertEquals(addedAt, c008Again.path("addedAt").asLong());
        JsonNode meta = readMeta();
        assertEquals(1, meta.path("addedItems").size());
        assertEquals("C008", meta.path("addedItems").get(0).path("itemId").asString());
        assertEquals(addedAt, meta.path("addedItems").get(0).path("addedAt").asLong());

        // Male catalog item uses tryon-male thumbnail root
        JsonNode c014 = addItem("C014");
        assertEquals("male", c014.path("gender").asString());
        assertEquals("藏青连帽卫衣", c014.path("nameZh").asString());
        assertEquals("#1D2951", c014.path("colorHex").asString());
        assertEquals("assets/tryon-male/thumbs/C014.webp", c014.path("thumbUrl").asString());
        assertEquals("mall", c014.path("source").asString());

        // Static egg returns static CartItem and is not persisted to addedItems
        JsonNode egg = addItem("EGG_F_COS_TOP");
        assertEquals("egg", egg.path("source").asString());
        assertTrue(egg.path("isEasterEgg").asBoolean());
        assertTrue(egg.path("addedAt").isNull());

        // Builtin item is idempotent 200 and does not write addedItems
        JsonNode builtin = addItem("C004");
        assertEquals("C004", builtin.path("itemId").asString());
        assertEquals("builtin", builtin.path("source").asString());
        assertTrue(builtin.path("addedAt").isNull());
        assertEquals(2, readMeta().path("addedItems").size());

        // CI import id -> 400 INVALID_PARAM
        mockMvc.perform(post("/api/cart/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemId\":\"CI201\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"))
                .andExpect(jsonPath("$.message").isString());

        // blank / missing itemId -> 400 INVALID_PARAM
        mockMvc.perform(post("/api/cart/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemId\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));
        mockMvc.perform(post("/api/cart/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));

        // unknown catalog / egg / arbitrary id -> 404 ITEM_NOT_FOUND
        mockMvc.perform(post("/api/cart/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemId\":\"C999\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"))
                .andExpect(jsonPath("$.message").isString());
        mockMvc.perform(post("/api/cart/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemId\":\"EGG_NOPE\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"));
        mockMvc.perform(post("/api/cart/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemId\":\"NOPE\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"));
    }

    @Test
    void listMergesAddedEggsBuiltinsImportsWithGenderFilterAndAddedAt() throws Exception {
        JsonNode c008 = addItem("C008");
        Thread.sleep(15L);
        JsonNode c006 = addItem("C006");
        Thread.sleep(15L);
        JsonNode c014 = addItem("C014");
        assertTrue(c008.path("addedAt").asLong() < c006.path("addedAt").asLong());
        assertTrue(c006.path("addedAt").asLong() < c014.path("addedAt").asLong());

        JsonNode all = getItems(null);
        assertEquals(30, all.path("maxItems").asInt());
        JsonNode items = all.path("items");
        assertEquals(15, items.size());
        assertEquals("C008", items.get(0).path("itemId").asString());
        assertEquals("C006", items.get(1).path("itemId").asString());
        assertEquals("C014", items.get(2).path("itemId").asString());
        assertEquals(c008.path("addedAt").asLong(), items.get(0).path("addedAt").asLong());
        assertEquals(c006.path("addedAt").asLong(), items.get(1).path("addedAt").asLong());
        assertEquals(c014.path("addedAt").asLong(), items.get(2).path("addedAt").asLong());
        assertEquals("mall", items.get(0).path("source").asString());

        // Eggs (6 female + 2 male) then builtins, seed addedAt must be null
        assertEquals("EGG_F_COS_TOP", items.get(3).path("itemId").asString());
        assertEquals("EGG_F_COS_BOTTOM", items.get(4).path("itemId").asString());
        assertEquals("EGG_F_HERON_TOP", items.get(5).path("itemId").asString());
        assertEquals("EGG_F_HERON_BOTTOM", items.get(6).path("itemId").asString());
        assertEquals("EGG_F_LETTER_TOP", items.get(7).path("itemId").asString());
        assertEquals("EGG_F_LETTER_BOTTOM", items.get(8).path("itemId").asString());
        assertEquals("EGG_M_STAGE_TOP", items.get(9).path("itemId").asString());
        assertEquals("EGG_M_STAGE_BOTTOM", items.get(10).path("itemId").asString());
        assertEquals("C004", items.get(11).path("itemId").asString());
        assertEquals("C002", items.get(12).path("itemId").asString());
        assertEquals("C013", items.get(13).path("itemId").asString());
        assertEquals("C016", items.get(14).path("itemId").asString());
        for (int i = 3; i < items.size(); i++) {
            assertTrue(items.get(i).path("addedAt").isNull(), "Seed item addedAt must be null");
        }

        // Gender filter applies to added mall items too
        JsonNode female = getItems("female");
        JsonNode fItems = female.path("items");
        assertEquals(10, fItems.size());
        assertEquals("C008", fItems.get(0).path("itemId").asString());
        assertEquals("C006", fItems.get(1).path("itemId").asString());
        assertEquals("EGG_F_COS_TOP", fItems.get(2).path("itemId").asString());
        assertEquals("EGG_F_COS_BOTTOM", fItems.get(3).path("itemId").asString());
        assertEquals("EGG_F_HERON_TOP", fItems.get(4).path("itemId").asString());
        assertEquals("EGG_F_HERON_BOTTOM", fItems.get(5).path("itemId").asString());
        assertEquals("EGG_F_LETTER_TOP", fItems.get(6).path("itemId").asString());
        assertEquals("EGG_F_LETTER_BOTTOM", fItems.get(7).path("itemId").asString());
        assertEquals("C004", fItems.get(8).path("itemId").asString());
        assertEquals("C002", fItems.get(9).path("itemId").asString());

        JsonNode male = getItems("male");
        JsonNode mItems = male.path("items");
        assertEquals(5, mItems.size());
        assertEquals("C014", mItems.get(0).path("itemId").asString());
        assertEquals("EGG_M_STAGE_TOP", mItems.get(1).path("itemId").asString());
        assertEquals("EGG_M_STAGE_BOTTOM", mItems.get(2).path("itemId").asString());
        assertEquals("C013", mItems.get(3).path("itemId").asString());
        assertEquals("C016", mItems.get(4).path("itemId").asString());

        mockMvc.perform(get("/api/cart/items").param("gender", "other"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_GENDER"));
    }

    @Test
    void deleteAddedImportedAndStaticItemsWritesMetaAndTombs() throws Exception {
        // 1. Delete added mall item
        addItem("C008");
        JsonNode afterAddedDelete = deleteItem("C008");
        assertEquals(12, afterAddedDelete.path("items").size());
        assertFalse(containsItem(afterAddedDelete.path("items"), "C008"));
        assertEquals(0, readMeta().path("addedItems").size());

        // 2. Import CI201 then delete it: meta removed and thumbnail file deleted
        byte[] png = createImageBytes("png", 24, 24);
        MvcResult importRes = mockMvc.perform(multipart("/api/cart/import")
                        .file(new MockMultipartFile("file", "shirt.png", "image/png", png))
                        .param("nameZh", "删除测试导入款")
                        .param("gender", "female")
                        .param("slot", "top")
                        .param("priceUsd", "35.50")
                        .param("origPriceUsd", "50.00")
                        .param("colorHex", "#123456"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode imported = objectMapper.readTree(importRes.getResponse().getContentAsString());
        assertEquals("CI201", imported.path("itemId").asString());
        assertEquals("import", imported.path("source").asString());
        assertTrue(imported.path("addedAt").isIntegralNumber());
        Path thumbFile = currentCartRoot.resolve("CI201.webp");
        assertTrue(Files.isRegularFile(thumbFile));
        assertTrue(containsItem(getItems(null).path("items"), "CI201"));

        JsonNode afterImportDelete = deleteItem("CI201");
        assertFalse(containsItem(afterImportDelete.path("items"), "CI201"));
        assertFalse(Files.exists(thumbFile), "Import thumbnail must be deleted with meta");
        assertEquals(0, readMeta().path("items").size());

        // 3. Delete static builtin / egg items -> removedIds tombstone, idempotent repeat 200
        JsonNode afterBuiltinDelete = deleteItem("C004");
        assertEquals(11, afterBuiltinDelete.path("items").size());
        assertFalse(containsItem(afterBuiltinDelete.path("items"), "C004"));
        JsonNode metaAfterBuiltin = readMeta();
        assertEquals(1, metaAfterBuiltin.path("removedIds").size());
        assertEquals("C004", metaAfterBuiltin.path("removedIds").get(0).asString());

        JsonNode afterEggDelete = deleteItem("EGG_F_COS_TOP");
        assertEquals(10, afterEggDelete.path("items").size());
        assertFalse(containsItem(afterEggDelete.path("items"), "EGG_F_COS_TOP"));
        JsonNode metaAfterEgg = readMeta();
        assertEquals(2, metaAfterEgg.path("removedIds").size());
        assertTrue(metaAfterEgg.path("removedIds").toString().contains("EGG_F_COS_TOP"));

        JsonNode repeatDelete = deleteItem("EGG_F_COS_TOP");
        assertEquals(10, repeatDelete.path("items").size());
        assertEquals(2, readMeta().path("removedIds").size());

        JsonNode female = getItems("female");
        assertEquals(6, female.path("items").size());
        assertEquals("EGG_F_COS_BOTTOM", female.path("items").get(0).path("itemId").asString());
        assertEquals("EGG_F_HERON_TOP", female.path("items").get(1).path("itemId").asString());
        assertEquals("EGG_F_HERON_BOTTOM", female.path("items").get(2).path("itemId").asString());
        assertEquals("EGG_F_LETTER_TOP", female.path("items").get(3).path("itemId").asString());
        assertEquals("EGG_F_LETTER_BOTTOM", female.path("items").get(4).path("itemId").asString());
        assertEquals("C002", female.path("items").get(5).path("itemId").asString());

        // 4. Unknown delete -> 404 ITEM_NOT_FOUND
        mockMvc.perform(delete("/api/cart/items/C999"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"))
                .andExpect(jsonPath("$.message").isString());
        mockMvc.perform(delete("/api/cart/items/CI999"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"));
    }

    @Test
    void legacyMetaWithoutNewFieldsLoadsAndReturnsStaticItems() throws Exception {
        Path isolated = tempRoot.resolve("cart-legacy-" + UUID.randomUUID().toString().substring(0, 8));
        Files.createDirectories(isolated);
        Files.writeString(isolated.resolve("cart-meta.json"),
                "{\"nextSequence\":203,\"items\":[]}", StandardCharsets.UTF_8);

        CartService service = newIsolatedCartService(isolated, 30);
        service.init();

        CartItemsResponse response = service.listCartItems(null);
        assertEquals(30, response.maxItems());
        assertEquals(12, response.items().size());
        assertEquals("EGG_F_COS_TOP", response.items().get(0).itemId());
        assertEquals("C004", response.items().get(8).itemId());
        for (CartItem item : response.items()) {
            assertNull(item.addedAt(), "Seed items keep null addedAt after legacy meta load");
        }
    }

    @Test
    void healDropsInvalidAddedItemsAndOversizedRemovedIds() throws Exception {
        Path isolated = tempRoot.resolve("cart-heal-" + UUID.randomUUID().toString().substring(0, 8));
        Files.createDirectories(isolated);

        Map<String, Object> legacyAdded = new LinkedHashMap<>();
        legacyAdded.put("itemId", "C008");
        legacyAdded.put("addedAt", 111L);
        List<Map<String, Object>> addedItems = new ArrayList<>();
        addedItems.add(legacyAdded);
        addedItems.add(Map.of("itemId", "BOGUS", "addedAt", 222L));
        addedItems.add(Map.of("itemId", "C999", "addedAt", 333L));
        addedItems.add(Map.of("itemId", "EGG_F_COS_TOP", "addedAt", 444L));
        addedItems.add(Map.of("itemId", "EGG_NOPE", "addedAt", 555L));
        List<String> removedIds = new ArrayList<>();
        removedIds.add("C004");
        removedIds.add("x".repeat(65));
        removedIds.add("C004");

        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("nextSequence", 203);
        meta.put("items", List.of());
        meta.put("addedItems", addedItems);
        meta.put("removedIds", removedIds);
        Files.writeString(isolated.resolve("cart-meta.json"),
                objectMapper.writeValueAsString(meta), StandardCharsets.UTF_8);

        CartService service = newIsolatedCartService(isolated, 30);
        service.init();

        JsonNode healedMeta = objectMapper.readTree(
                Files.readString(isolated.resolve("cart-meta.json"), StandardCharsets.UTF_8));
        JsonNode healedAdded = healedMeta.path("addedItems");
        assertEquals(2, healedAdded.size());
        assertEquals("C008", healedAdded.get(0).path("itemId").asString());
        assertEquals(111L, healedAdded.get(0).path("addedAt").asLong());
        assertEquals("EGG_F_COS_TOP", healedAdded.get(1).path("itemId").asString());
        assertFalse(healedMeta.path("addedItems").toString().contains("BOGUS"));
        assertFalse(healedMeta.path("addedItems").toString().contains("C999"));
        assertFalse(healedMeta.path("addedItems").toString().contains("EGG_NOPE"));
        JsonNode healedRemoved = healedMeta.path("removedIds");
        assertEquals(1, healedRemoved.size());
        assertEquals("C004", healedRemoved.get(0).asString());

        CartItemsResponse response = service.listCartItems(null);
        assertEquals(12, response.items().size());
        assertEquals("C008", response.items().get(0).itemId());
        assertEquals("mall", response.items().get(0).source());
        assertEquals(Long.valueOf(111L), response.items().get(0).addedAt());
        assertEquals("EGG_F_COS_TOP", response.items().get(1).itemId());
        assertEquals("egg", response.items().get(1).source());
        assertNull(response.items().get(1).addedAt());
        int eggCount = 0;
        for (CartItem item : response.items()) {
            if ("EGG_F_COS_TOP".equals(item.itemId())) {
                eggCount++;
            }
            assertNotEquals("BOGUS", item.itemId());
            assertNotEquals("C999", item.itemId());
            assertNotEquals("EGG_NOPE", item.itemId());
            assertNotEquals("C004", item.itemId());
        }
        assertEquals(1, eggCount, "EGG item must appear only once");
    }

    @Test
    void addCheckoutOrdersLogAndDeleteClosedLoop() throws Exception {
        addItem("C008");
        addItem("C006");
        JsonNode cart = getItems(null);
        assertTrue(containsItem(cart.path("items"), "C008"));
        assertTrue(containsItem(cart.path("items"), "C006"));

        MvcResult checkoutRes = mockMvc.perform(post("/api/cart/checkout-mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":\"u_flow\",\"items\":[{\"itemId\":\"C008\"},{\"itemId\":\"C006\"}]}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode checkout = objectMapper.readTree(checkoutRes.getResponse().getContentAsString());
        assertEquals(49.98, checkout.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(34.98, checkout.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(34.98, checkout.path("finalPayUsd").asDouble(), 0.0001);
        assertEquals(2, checkout.path("itemCount").asInt());
        String orderNo = checkout.path("orderNo").asString();

        Path ordersFile = currentCartRoot.resolve("orders.jsonl");
        List<String> orderLines = Files.readAllLines(ordersFile, StandardCharsets.UTF_8);
        assertEquals(1, orderLines.size());
        JsonNode logged = objectMapper.readTree(orderLines.get(0));
        assertEquals(orderNo, logged.path("orderNo").asString());
        assertEquals("u_flow", logged.path("userId").asString());
        assertEquals(2, logged.path("items").size());
        assertEquals("C008", logged.path("items").get(0).path("itemId").asString());
        assertEquals("C006", logged.path("items").get(1).path("itemId").asString());

        JsonNode afterFirstDelete = deleteItem("C008");
        assertFalse(containsItem(afterFirstDelete.path("items"), "C008"));
        JsonNode afterSecondDelete = deleteItem("C006");
        assertFalse(containsItem(afterSecondDelete.path("items"), "C006"));
        assertEquals(12, afterSecondDelete.path("items").size());
        assertEquals(1, Files.readAllLines(ordersFile, StandardCharsets.UTF_8).size());
    }

    @Test
    void builtinOnlyMallItemsAddMergeDeleteAndSurviveMetaReload() throws Exception {
        JsonNode c071 = addItem("C071");
        assertEquals("C071", c071.path("itemId").asString());
        assertEquals("雾灰蕾丝系带开衫", c071.path("nameZh").asString());
        assertEquals("female", c071.path("gender").asString());
        assertEquals("top", c071.path("slot").asString());
        assertEquals(24.99, c071.path("priceUsd").asDouble(), 0.0001);
        assertEquals(34.99, c071.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals("#9EA3AB", c071.path("colorHex").asString());
        assertEquals("assets/tryon/thumbs/C071.webp", c071.path("thumbUrl").asString());
        assertFalse(c071.path("isEasterEgg").asBoolean());
        assertFalse(c071.path("custom").asBoolean());
        assertFalse(c071.path("cropped").asBoolean());
        assertTrue(c071.path("eggTag").isNull());
        assertEquals("mall", c071.path("source").asString());
        assertTrue(c071.path("addedAt").isIntegralNumber());
        long c071AddedAt = c071.path("addedAt").asLong();
        assertTrue(c071AddedAt > 0);

        Thread.sleep(15L);
        JsonNode c081 = addItem("C081");
        assertEquals("C081", c081.path("itemId").asString());
        assertEquals("灰蓝垂感阔腿裤", c081.path("nameZh").asString());
        assertEquals("female", c081.path("gender").asString());
        assertEquals("bottom", c081.path("slot").asString());
        assertEquals(23.99, c081.path("priceUsd").asDouble(), 0.0001);
        assertEquals(32.99, c081.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals("#6C8EAD", c081.path("colorHex").asString());
        assertEquals("assets/tryon/thumbs/C081.webp", c081.path("thumbUrl").asString());
        assertEquals("mall", c081.path("source").asString());
        long c081AddedAt = c081.path("addedAt").asLong();
        assertTrue(c081AddedAt > c071AddedAt);

        Thread.sleep(15L);
        JsonNode m002 = addItem("M002");
        assertEquals("M002", m002.path("itemId").asString());
        assertEquals("酒红高腰西装裤（男款）", m002.path("nameZh").asString());
        assertEquals("male", m002.path("gender").asString());
        assertEquals("bottom", m002.path("slot").asString());
        assertEquals(22.99, m002.path("priceUsd").asDouble(), 0.0001);
        assertEquals(29.99, m002.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals("#722F37", m002.path("colorHex").asString());
        assertEquals("assets/tryon-male/thumbs/M002.webp", m002.path("thumbUrl").asString());
        assertEquals("mall", m002.path("source").asString());
        long m002AddedAt = m002.path("addedAt").asLong();
        assertTrue(m002AddedAt > c081AddedAt);

        // Idempotent repeat keeps original addedAt and does not duplicate meta
        JsonNode c071Again = addItem("C071");
        assertEquals(c071AddedAt, c071Again.path("addedAt").asLong());
        JsonNode meta = readMeta();
        assertEquals(3, meta.path("addedItems").size());
        assertEquals("C071", meta.path("addedItems").get(0).path("itemId").asString());
        assertEquals(c071AddedAt, meta.path("addedItems").get(0).path("addedAt").asLong());
        assertEquals("C081", meta.path("addedItems").get(1).path("itemId").asString());
        assertEquals(m002AddedAt, meta.path("addedItems").get(2).path("addedAt").asLong());

        // GET merge: added items first sorted by addedAt asc, then 8 eggs + 4 builtins
        JsonNode all = getItems(null);
        JsonNode items = all.path("items");
        assertEquals(15, items.size());
        assertEquals("C071", items.get(0).path("itemId").asString());
        assertEquals("C081", items.get(1).path("itemId").asString());
        assertEquals("M002", items.get(2).path("itemId").asString());
        assertEquals(c071AddedAt, items.get(0).path("addedAt").asLong());
        assertEquals(c081AddedAt, items.get(1).path("addedAt").asLong());
        assertEquals(m002AddedAt, items.get(2).path("addedAt").asLong());
        for (int i = 0; i < 3; i++) {
            JsonNode item = items.get(i);
            assertEquals("mall", item.path("source").asString());
            assertFalse(item.path("nameZh").asString().isBlank());
            assertTrue(item.path("thumbUrl").asString().endsWith(item.path("itemId").asString() + ".webp"));
        }

        // Gender filter resolves builtin-only items with expected gender
        JsonNode female = getItems("female");
        assertEquals(10, female.path("items").size());
        assertEquals("C071", female.path("items").get(0).path("itemId").asString());
        assertEquals("C081", female.path("items").get(1).path("itemId").asString());
        JsonNode male = getItems("male");
        assertEquals(5, male.path("items").size());
        assertEquals("M002", male.path("items").get(0).path("itemId").asString());

        // DELETE removes only requested builtin-only item and persists meta
        JsonNode afterDeleteC071 = deleteItem("C071");
        assertEquals(14, afterDeleteC071.path("items").size());
        assertFalse(containsItem(afterDeleteC071.path("items"), "C071"));
        assertTrue(containsItem(afterDeleteC071.path("items"), "C081"));
        assertTrue(containsItem(afterDeleteC071.path("items"), "M002"));
        assertEquals(2, readMeta().path("addedItems").size());

        // Reloading cart-meta from disk in a fresh CartService keeps remaining builtin-only items
        CartService reloaded = newIsolatedCartService(currentCartRoot, 30);
        reloaded.init();
        CartItemsResponse reloadedResponse = reloaded.listCartItems(null);
        assertEquals(14, reloadedResponse.items().size());
        CartItem reloadedC081 = reloadedResponse.items().stream()
                .filter(i -> "C081".equals(i.itemId())).findFirst().orElseThrow();
        assertEquals("灰蓝垂感阔腿裤", reloadedC081.nameZh());
        assertEquals(Long.valueOf(c081AddedAt), reloadedC081.addedAt());
        assertEquals("mall", reloadedC081.source());
        assertEquals("assets/tryon/thumbs/C081.webp", reloadedC081.thumbUrl());
        CartItem reloadedM002 = reloadedResponse.items().stream()
                .filter(i -> "M002".equals(i.itemId())).findFirst().orElseThrow();
        assertEquals("酒红高腰西装裤（男款）", reloadedM002.nameZh());
        assertEquals(Long.valueOf(m002AddedAt), reloadedM002.addedAt());
        assertEquals("assets/tryon-male/thumbs/M002.webp", reloadedM002.thumbUrl());
        assertTrue(reloadedResponse.items().stream().noneMatch(i -> "C071".equals(i.itemId())));
    }

    @Test
    void unknownMallIdsStillReturn404AfterBuiltinResolution() throws Exception {
        addItem("C071");
        addItem("C081");
        addItem("M002");
        String[] unknownIds = {"C999", "M999", "NOPE", "EGG_NOPE"};
        for (String unknownId : unknownIds) {
            mockMvc.perform(post("/api/cart/items")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"itemId\":\"" + unknownId + "\"}"))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"))
                    .andExpect(jsonPath("$.message").isString());
        }
        mockMvc.perform(delete("/api/cart/items/C999"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"));
        JsonNode added = readMeta().path("addedItems");
        assertEquals(3, added.size());
        assertFalse(added.toString().contains("C999"));
        assertFalse(added.toString().contains("M999"));
        assertFalse(added.toString().contains("NOPE"));
    }

    private CartService newIsolatedCartService(Path cartRoot, int maxItems) {
        return new CartService(
                cartRoot.toString(),
                maxItems,
                pathValidator,
                tryonWorkerClient,
                dataCatalogService,
                tryonWardrobeService,
                activityManagerService,
                objectMapper);
    }

    private JsonNode addItem(String itemId) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/cart/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemId\":\"" + itemId + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    private JsonNode deleteItem(String itemId) throws Exception {
        MvcResult res = mockMvc.perform(delete("/api/cart/items/" + itemId))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    private JsonNode getItems(String gender) throws Exception {
        var request = get("/api/cart/items");
        if (gender != null) {
            request.param("gender", gender);
        }
        MvcResult res = mockMvc.perform(request)
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    private JsonNode readMeta() throws IOException {
        Path metaFile = currentCartRoot.resolve("cart-meta.json");
        assertTrue(Files.isRegularFile(metaFile), "cart-meta.json must exist");
        return objectMapper.readTree(Files.readString(metaFile, StandardCharsets.UTF_8));
    }

    private static boolean containsItem(JsonNode items, String itemId) {
        for (int i = 0; i < items.size(); i++) {
            if (itemId.equals(items.get(i).path("itemId").asString())) {
                return true;
            }
        }
        return false;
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
}
