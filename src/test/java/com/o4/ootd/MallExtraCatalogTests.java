// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd;

import com.o4.ootd.model.CatalogItem;
import com.o4.ootd.service.DataCatalogService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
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
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.matchesPattern;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * H13 路径A：独立补充目录 catalog-extra.csv（男装16新款 T001-T008 / K001-K008）。
 * 验证加性接入不破坏 base 60 款目录、12 色与男档 wardrobe 3上衣/3下装+矩阵16 的冻结契约。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class MallExtraCatalogTests {

    @TempDir
    static Path tempRoot;

    private static Path currentTryonRoot;
    private static Path currentCartRoot;
    private static Path currentPlazaRoot;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws IOException {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        currentTryonRoot = tempRoot.resolve("tryon-extra-" + suffix);
        currentCartRoot = tempRoot.resolve("cart-extra-" + suffix);
        currentPlazaRoot = tempRoot.resolve("plaza-extra-" + suffix);
        Files.createDirectories(currentTryonRoot);
        Files.createDirectories(currentCartRoot);
        Files.createDirectories(currentPlazaRoot);
        registry.add("tryon.storage.root", () -> currentTryonRoot.toString());
        registry.add("o4.runtime.cart-root", () -> currentCartRoot.toString());
        registry.add("o4.runtime.plaza-root", () -> currentPlazaRoot.toString());
    }

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DataCatalogService catalogService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build();
    }

    @Test
    void baseCatalogStaysSixtyWithTwelveColorsAndMaleWardrobeFrozen() throws Exception {
        // base 目录冻结契约：60 款、12 色、TOP 槽位 10 个，补充目录完全独立
        List<CatalogItem> base = catalogService.listCatalog(null, 100);
        assertEquals(60, base.size());
        Set<String> distinctColors = base.stream().map(CatalogItem::colorHex).collect(Collectors.toSet());
        assertEquals(12, distinctColors.size());
        assertEquals(10L, base.stream().filter(i -> "TOP".equals(i.slot())).count());
        assertEquals(5L, base.stream().filter(i -> "BOTTOM".equals(i.slot())).count());
        assertTrue(base.stream().noneMatch(i -> i.itemId().startsWith("T") || i.itemId().startsWith("K")));

        assertEquals(16, catalogService.listExtraCatalog().size());

        mockMvc.perform(get("/api/catalog").param("limit", "100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data", hasSize(60)));

        // 男档 wardrobe 冻结契约：3上衣/3下装 + 矩阵16（路径A 不触碰 wardrobe builtin）
        MvcResult wardrobeRes = mockMvc.perform(get("/api/tryon/wardrobe").param("gender", "male"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tops.length()").value(3))
                .andExpect(jsonPath("$.bottoms.length()").value(3))
                .andReturn();
        JsonNode wardrobe = objectMapper.readTree(wardrobeRes.getResponse().getContentAsString());
        assertEquals(16, wardrobe.path("matrixMap").size());
        assertEquals("assets/tryon-male/NONE_NONE.webp", wardrobe.path("matrixMap").path("NONE_NONE").asString());
    }

    @Test
    void findCatalogItemResolvesExtraWithCorrectSlotGenderAndPrice() {
        CatalogItem t001 = catalogService.findCatalogItem("T001").orElseThrow();
        assertEquals("奶白圆领针织毛衣", t001.nameZh());
        assertEquals("男装", t001.category());
        assertEquals("TOP", t001.slot());
        assertEquals(21.99, t001.priceUsd(), 0.0001);
        assertEquals(29.99, t001.origPriceUsd(), 0.0001);
        assertEquals("#F2EDE4", t001.colorHex());
        assertTrue(t001.tags().contains("新款"));
        assertTrue(t001.tags().contains("男装"));

        CatalogItem k001 = catalogService.findCatalogItem("K001").orElseThrow();
        assertEquals("卡其工装阔腿裤", k001.nameZh());
        assertEquals("男装", k001.category());
        assertEquals("BOTTOM", k001.slot());
        assertEquals(23.99, k001.priceUsd(), 0.0001);
        assertEquals(31.99, k001.origPriceUsd(), 0.0001);
        assertEquals("#B79B72", k001.colorHex());

        // 补充目录使用新款专属色板（黑色 #22252A 与 base #1C1C1E 隔离），base 色值不受影响
        assertEquals("#2748A0", catalogService.findCatalogItem("T002").orElseThrow().colorHex());
        assertEquals("#1D2951", catalogService.findCatalogItem("C014").orElseThrow().colorHex());
        assertEquals("#22252A", catalogService.findCatalogItem("K002").orElseThrow().colorHex());
        assertEquals("#8A5A33", catalogService.findCatalogItem("K008").orElseThrow().colorHex());

        assertTrue(catalogService.findCatalogItem("T008").isPresent());
        assertTrue(catalogService.findCatalogItem("K008").isPresent());
        assertTrue(catalogService.findCatalogItem("K999").isEmpty());
        assertTrue(catalogService.findCatalogItem("T999").isEmpty());

        // base 优先：既有 id 行为不变（M002 为 wardrobe builtin，不在 catalog，仍走原兜底链路）
        assertEquals("DRESS", catalogService.findCatalogItem("C001").orElseThrow().slot());
        assertEquals("BOTTOM", catalogService.findCatalogItem("C012").orElseThrow().slot());
        assertTrue(catalogService.findCatalogItem("M002").isEmpty());
    }

    @Test
    void extraEndpointReturnsSixteenMaleItems() throws Exception {
        mockMvc.perform(get("/api/catalog/extra"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data", hasSize(16)))
                .andExpect(jsonPath("$.data[*].category", everyItem(org.hamcrest.Matchers.equalTo("男装"))))
                .andExpect(jsonPath("$.data[*].colorHex", everyItem(matchesPattern("^#[0-9A-F]{6}$"))));

        MvcResult res = mockMvc.perform(get("/api/catalog/extra"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode data = objectMapper.readTree(res.getResponse().getContentAsString()).path("data");
        Map<String, String> expectedNames = Map.ofEntries(
                Map.entry("T001", "奶白圆领针织毛衣"),
                Map.entry("T002", "蓝白拼色立领运动夹克"),
                Map.entry("T003", "深灰V领叠穿针织毛衣"),
                Map.entry("T004", "浅灰连帽羽绒服"),
                Map.entry("T005", "黑色单排扣西装外套"),
                Map.entry("T006", "黑色连帽羽绒服（浅灰内衬）"),
                Map.entry("T007", "黑色圆领卫衣"),
                Map.entry("T008", "黑白拼色连帽冲锋衣"),
                Map.entry("K001", "卡其工装阔腿裤"),
                Map.entry("K002", "黑色抽绳阔腿卫裤"),
                Map.entry("K003", "浅灰束脚工装裤"),
                Map.entry("K004", "黑橙拼色工装束脚裤"),
                Map.entry("K005", "炭黑高腰阔腿西裤"),
                Map.entry("K006", "浅蓝水洗做旧微喇牛仔裤"),
                Map.entry("K007", "宝蓝色运动卫裤"),
                Map.entry("K008", "棕色格纹背带西裤")
        );
        int tops = 0;
        int bottoms = 0;
        for (int i = 0; i < data.size(); i += 1) {
            JsonNode item = data.get(i);
            String itemId = item.path("itemId").asString();
            assertTrue(itemId.matches("^[TK]\\d{3}$"), "Unexpected extra itemId: " + itemId);
            assertEquals(expectedNames.get(itemId), item.path("nameZh").asString(), "name mismatch for " + itemId);
            assertTrue(new ClassPathResource("static/assets/tryon-male/thumbs/" + itemId + ".webp").exists(),
                    "thumb missing for " + itemId);
            if ("TOP".equals(item.path("slot").asString())) {
                tops += 1;
                assertTrue(itemId.startsWith("T"));
            } else if ("BOTTOM".equals(item.path("slot").asString())) {
                bottoms += 1;
                assertTrue(itemId.startsWith("K"));
            } else {
                fail("Extra item must be TOP or BOTTOM: " + itemId);
            }
            double rating = item.path("rating").asDouble();
            assertTrue(rating >= 4.5 && rating <= 4.9, "rating out of range for " + itemId);
            boolean hasNewTag = false;
            boolean hasMaleTag = false;
            for (int t = 0; t < item.path("tags").size(); t += 1) {
                String tag = item.path("tags").get(t).asString();
                if ("新款".equals(tag)) hasNewTag = true;
                if ("男装".equals(tag)) hasMaleTag = true;
            }
            assertTrue(hasNewTag && hasMaleTag, "tags must contain 新款|男装 for " + itemId);
        }
        assertEquals(8, tops);
        assertEquals(8, bottoms);
    }

    @Test
    void addExtraMaleItemToCartUsesMaleThumbAndMallSource() throws Exception {
        JsonNode k001 = addItem("K001");
        assertEquals("K001", k001.path("itemId").asString());
        assertEquals("卡其工装阔腿裤", k001.path("nameZh").asString());
        assertEquals("male", k001.path("gender").asString());
        assertEquals("bottom", k001.path("slot").asString());
        assertEquals(23.99, k001.path("priceUsd").asDouble(), 0.0001);
        assertEquals(31.99, k001.path("origPriceUsd").asDouble(), 0.0001);
        assertEquals("#B79B72", k001.path("colorHex").asString());
        assertEquals("assets/tryon-male/thumbs/K001.webp", k001.path("thumbUrl").asString());
        assertEquals("mall", k001.path("source").asString());
        assertTrue(k001.path("addedAt").isIntegralNumber());

        JsonNode t001 = addItem("T001");
        assertEquals("male", t001.path("gender").asString());
        assertEquals("top", t001.path("slot").asString());
        assertEquals(21.99, t001.path("priceUsd").asDouble(), 0.0001);
        assertEquals("#F2EDE4", t001.path("colorHex").asString());
        assertEquals("assets/tryon-male/thumbs/T001.webp", t001.path("thumbUrl").asString());
        assertEquals("mall", t001.path("source").asString());

        // 男档列表可见新款
        MvcResult maleRes = mockMvc.perform(get("/api/cart/items").param("gender", "male"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode maleItems = objectMapper.readTree(maleRes.getResponse().getContentAsString()).path("items");
        assertTrue(containsItem(maleItems, "K001"));
        assertTrue(containsItem(maleItems, "T001"));
    }

    @Test
    void checkoutExtraItemsWritesOrdersLog() throws Exception {
        addItem("T001");
        addItem("K001");

        MvcResult checkoutRes = mockMvc.perform(post("/api/cart/checkout-mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":\"u_extra\",\"items\":[{\"itemId\":\"T001\"},{\"itemId\":\"K001\"}]}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode checkout = objectMapper.readTree(checkoutRes.getResponse().getContentAsString());
        assertEquals(2, checkout.path("itemCount").asInt());
        // T001 21.99/29.99 + K001 23.99/31.99
        assertEquals(61.98, checkout.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(45.98, checkout.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(45.98, checkout.path("finalPayUsd").asDouble(), 0.0001);
        String orderNo = checkout.path("orderNo").asString();
        assertFalse(orderNo.isBlank());

        Path ordersFile = currentCartRoot.resolve("orders.jsonl");
        assertTrue(Files.isRegularFile(ordersFile), "orders.jsonl must be written");
        List<String> orderLines = Files.readAllLines(ordersFile, StandardCharsets.UTF_8);
        assertEquals(1, orderLines.size());
        JsonNode logged = objectMapper.readTree(orderLines.get(0));
        assertEquals(orderNo, logged.path("orderNo").asString());
        assertEquals("u_extra", logged.path("userId").asString());
        assertEquals(2, logged.path("items").size());
        assertEquals("T001", logged.path("items").get(0).path("itemId").asString());
        assertEquals("K001", logged.path("items").get(1).path("itemId").asString());
    }

    @Test
    void unknownExtraIdsReturn404() throws Exception {
        mockMvc.perform(post("/api/cart/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemId\":\"K999\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"))
                .andExpect(jsonPath("$.message").isString());
        mockMvc.perform(post("/api/cart/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemId\":\"T999\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"));
        mockMvc.perform(delete("/api/cart/items/K999"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"));
    }

    private JsonNode addItem(String itemId) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/cart/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemId\":\"" + itemId + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    private static boolean containsItem(JsonNode items, String itemId) {
        for (int i = 0; i < items.size(); i += 1) {
            if (itemId.equals(items.get(i).path("itemId").asString())) {
                return true;
            }
        }
        return false;
    }
}