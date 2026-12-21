// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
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
import java.util.UUID;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * H17 多件结算护栏回归：结算上限 20 放宽到 50。
 * 隔离方式与 MallCartFlowTests 一致：temp 根目录 + 独立 cart/tryon/plaza 子目录 + mock worker，
 * 每个用例独立 Spring 上下文与存储根，不触碰既有测试与真实运行时数据。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class MallBulkCheckoutTests {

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
        currentTryonRoot = tempRoot.resolve("tryon-bulk-" + suffix);
        currentCartRoot = tempRoot.resolve("cart-bulk-" + suffix);
        currentPlazaRoot = tempRoot.resolve("plaza-bulk-" + suffix);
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

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build();
    }

    @Test
    void threeItemCheckoutAppliesCouponAndPersistsOrderLog() throws Exception {
        // 3 件（旧上限 2 件之外）：C008 16.99/22.99 + C006 17.99/26.99 + C004 23.99/28.99
        // promo 58.97 >= T2_COUPON_15 门槛 49，券面额 15 -> 应付 43.97
        String payload = "{\"userId\":\"u_bulk3\",\"items\":[{\"itemId\":\"C008\"},{\"itemId\":\"C006\"},"
                + "{\"itemId\":\"C004\"}],\"appliedCouponId\":\"T2_COUPON_15\"}";
        MvcResult res = mockMvc.perform(post("/api/cart/checkout-mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode checkout = objectMapper.readTree(res.getResponse().getContentAsString());
        assertEquals(78.97, checkout.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(58.97, checkout.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(15.0, checkout.path("couponSavedUsd").asDouble(), 0.0001);
        assertEquals(43.97, checkout.path("finalPayUsd").asDouble(), 0.0001);
        // 应付 = 折后总价 - 券抵扣（券语义按总价计算，天然支持多件）
        assertEquals(checkout.path("promoTotalUsd").asDouble() - checkout.path("couponSavedUsd").asDouble(),
                checkout.path("finalPayUsd").asDouble(), 0.0001);
        assertEquals(44.3, checkout.path("savedPct").asDouble(), 0.0001);
        assertEquals(3, checkout.path("itemCount").asInt());
        assertTrue(checkout.path("couponNote").asString().contains("满 49 可用"));
        assertTrue(checkout.path("couponNote").asString().contains("15"));
        String orderNo = checkout.path("orderNo").asString();
        assertTrue(orderNo.matches("^MOCK\\d{18}$"), "Unexpected orderNo: " + orderNo);

        // 台账结构不变：orders.jsonl 追加一行，字段与单件/两件结算一致
        Path ordersFile = currentCartRoot.resolve("orders.jsonl");
        assertTrue(Files.isRegularFile(ordersFile));
        var orderLines = Files.readAllLines(ordersFile, StandardCharsets.UTF_8);
        assertEquals(1, orderLines.size());
        JsonNode logged = objectMapper.readTree(orderLines.get(0));
        assertEquals(orderNo, logged.path("orderNo").asString());
        assertEquals("u_bulk3", logged.path("userId").asString());
        assertEquals("T2_COUPON_15", logged.path("appliedCouponId").asString());
        assertEquals(3, logged.path("items").size());
        assertEquals("C008", logged.path("items").get(0).path("itemId").asString());
        assertEquals("C006", logged.path("items").get(1).path("itemId").asString());
        assertEquals("C004", logged.path("items").get(2).path("itemId").asString());
        assertEquals(3, logged.path("itemCount").asInt());
        assertEquals(43.97, logged.path("finalPayUsd").asDouble(), 0.0001);
    }

    @Test
    void twentyFiveItemCheckoutSucceeds() throws Exception {
        // 25 行（旧上限 20 之外、新上限 50 之内）：同款 C004 重复行，与既有测试构造方式一致
        MvcResult res = mockMvc.perform(post("/api/cart/checkout-mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(repeatedItemsPayload("u_bulk25", "C004", 25)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode checkout = objectMapper.readTree(res.getResponse().getContentAsString());
        assertEquals(25, checkout.path("itemCount").asInt());
        // C004 单价 23.99/28.99：25 件 promo 599.75、orig 724.75，无券应付=总价
        assertEquals(724.75, checkout.path("origTotalUsd").asDouble(), 0.0001);
        assertEquals(599.75, checkout.path("promoTotalUsd").asDouble(), 0.0001);
        assertEquals(0.0, checkout.path("couponSavedUsd").asDouble(), 0.0001);
        assertEquals(599.75, checkout.path("finalPayUsd").asDouble(), 0.0001);
        assertTrue(checkout.path("couponNote").isNull());
        assertTrue(checkout.path("orderNo").asString().matches("^MOCK\\d{18}$"));

        Path ordersFile = currentCartRoot.resolve("orders.jsonl");
        var orderLines = Files.readAllLines(ordersFile, StandardCharsets.UTF_8);
        assertEquals(1, orderLines.size());
        JsonNode logged = objectMapper.readTree(orderLines.get(0));
        assertEquals("u_bulk25", logged.path("userId").asString());
        assertEquals(25, logged.path("items").size());
        assertEquals(25, logged.path("itemCount").asInt());
    }

    @Test
    void fiftyOneItemCheckoutRejected() throws Exception {
        // 51 行超出新护栏 50：400 INVALID_PARAM，提示同步为 50，且不写台账
        mockMvc.perform(post("/api/cart/checkout-mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(repeatedItemsPayload("u_bulk51", "C004", 51)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"))
                .andExpect(jsonPath("$.message").value("items 最多支持 50 项"));
        assertFalse(Files.exists(currentCartRoot.resolve("orders.jsonl")),
                "超出护栏的结算不得写入订单台账");
    }

    private static String repeatedItemsPayload(String userId, String itemId, int count) {
        StringBuilder sb = new StringBuilder("{\"userId\":\"").append(userId).append("\",\"items\":[");
        for (int i = 0; i < count; i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append("{\"itemId\":\"").append(itemId).append("\"}");
        }
        sb.append("]}");
        return sb.toString();
    }
}
