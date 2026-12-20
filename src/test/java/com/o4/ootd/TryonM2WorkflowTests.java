package com.o4.ootd;

import com.o4.ootd.config.TryonExceptionHandler.TryonApiException;
import com.o4.ootd.model.TryonModels.CustomItemMeta;
import com.o4.ootd.model.TryonModels.TryonDeleteResponse;
import com.o4.ootd.model.TryonModels.TryonItemUploadResponse;
import com.o4.ootd.model.TryonModels.TryonTaskStatus;
import com.o4.ootd.model.TryonModels.TryonTaskView;
import com.o4.ootd.model.TryonModels.TryonWardrobeItem;
import com.o4.ootd.model.TryonModels.TryonWardrobeResponse;
import com.o4.ootd.model.TryonModels.WardrobeMetaStore;
import com.o4.ootd.service.DataCatalogService;
import com.o4.ootd.service.TryonPathValidator;
import com.o4.ootd.service.TryonWardrobeService;
import com.o4.ootd.service.TryonWorkerClient;
import com.sun.net.httpserver.HttpExchange;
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
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class TryonM2WorkflowTests {

    @TempDir
    static Path tempRoot;

    private static Path currentStorageRoot;
    private static HttpServer mockWorker;
    private static final AtomicReference<String> healthMode = new AtomicReference<>("ok");
    private static final AtomicReference<Function<GenerateContext, GenerateAction>> generateHandler =
            new AtomicReference<>();
    private static final AtomicInteger currentConcurrent = new AtomicInteger(0);
    private static final AtomicInteger maxConcurrent = new AtomicInteger(0);
    private static final AtomicInteger generateCallCount = new AtomicInteger(0);
    private static final List<CapturedGenerateRequest> capturedRequests = new CopyOnWriteArrayList<>();
    private static byte[] sampleWebpBytes;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws IOException {
        currentStorageRoot = tempRoot.resolve("tryon-m2-storage-" + UUID.randomUUID().toString().substring(0, 8));
        Files.createDirectories(currentStorageRoot);
        if (sampleWebpBytes == null) {
            sampleWebpBytes = Files.readAllBytes(Path.of("src/main/resources/static/assets/tryon/NONE_NONE.webp"));
        }
        if (mockWorker == null) {
            mockWorker = startMockWorker();
        }
        registry.add("tryon.storage.root", () -> currentStorageRoot.toString());
        registry.add("tryon.worker.base-url", () -> "http://127.0.0.1:" + mockWorker.getAddress().getPort());
    }

    private static HttpServer startMockWorker() throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(Executors.newCachedThreadPool());
        server.createContext("/v1/health", exchange -> {
            String mode = healthMode.get();
            int status;
            byte[] body;
            if ("offline".equals(mode)) {
                status = 500;
                body = "{\"status\":\"error\"}".getBytes(StandardCharsets.UTF_8);
            } else {
                status = 200;
                body = "{\"status\":\"ok\",\"provider\":\"mock\",\"gpu\":\"mock-cpu\",\"readyGenders\":[\"female\",\"male\"]}"
                        .getBytes(StandardCharsets.UTF_8);
            }
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(body);
            }
        });
        server.createContext("/v1/tryon/generate", exchange -> {
            int active = currentConcurrent.incrementAndGet();
            maxConcurrent.accumulateAndGet(active, Math::max);
            int seq = generateCallCount.incrementAndGet();
            try {
                byte[] reqBytes = exchange.getRequestBody().readAllBytes();
                String contentType = exchange.getRequestHeaders().getFirst("Content-Type");
                CapturedGenerateRequest captured = parseMultipartRequest(seq, contentType, reqBytes);
                capturedRequests.add(captured);

                String rawReq = new String(reqBytes, StandardCharsets.ISO_8859_1);
                Function<GenerateContext, GenerateAction> handler = generateHandler.get();
                GenerateAction action = handler != null
                        ? handler.apply(new GenerateContext(seq, rawReq, captured))
                        : GenerateAction.ok(sampleWebpBytes, 0L);

                if (action.delayMs > 0) {
                    Thread.sleep(action.delayMs);
                }
                if (action.status == 200) {
                    exchange.getResponseHeaders().add("Content-Type", "image/webp");
                    exchange.getResponseHeaders().add("X-Tryon-Provider", "mock");
                    exchange.getResponseHeaders().add("X-Tryon-Elapsed-Ms", "12");
                    exchange.sendResponseHeaders(200, action.body.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(action.body);
                    }
                } else {
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
                    exchange.sendResponseHeaders(action.status, action.body.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(action.body);
                    }
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                sendFallbackError(exchange);
            } finally {
                currentConcurrent.decrementAndGet();
            }
        });
        server.start();
        return server;
    }

    private static void sendFallbackError(HttpExchange exchange) throws IOException {
        byte[] err = "{\"code\":\"INTERRUPTED\",\"message\":\"interrupted\"}".getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(503, err.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(err);
        }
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
    private DataCatalogService dataCatalogService;

    @Autowired
    private TryonPathValidator pathValidator;

    @Autowired
    private TryonWorkerClient tryonWorkerClient;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build();
        healthMode.set("ok");
        currentConcurrent.set(0);
        maxConcurrent.set(0);
        generateCallCount.set(0);
        capturedRequests.clear();
        generateHandler.set(ctx -> GenerateAction.ok(sampleWebpBytes, 0L));
    }

    @Test
    void builtin16Plus16WardrobeMetadataAndMatrixAlignForFemaleAndMale() throws Exception {
        // 1. Default gender=female
        MvcResult defaultRes = mockMvc.perform(get("/api/tryon/wardrobe"))
                .andExpect(status().isOk())
                .andReturn();
        TryonWardrobeResponse female = objectMapper.readValue(
                defaultRes.getResponse().getContentAsString(), TryonWardrobeResponse.class);
        assertEquals("female", female.gender());
        assertEquals(5, female.maxCustomItems());
        assertEquals(0, female.customCount());
        assertEquals(List.of("C004", "C008", "C003", "C071", "C072", "C073", "C074", "C075", "C091", "C111", "C112"),
                female.tops().stream().map(TryonWardrobeItem::itemId).toList());
        assertEquals(List.of("C002", "C006", "C062", "C081", "C082", "C083", "C084", "C085", "C101", "C121", "C122"),
                female.bottoms().stream().map(TryonWardrobeItem::itemId).toList());

        TryonWardrobeItem c003 = female.tops().stream()
                .filter(i -> "C003".equals(i.itemId())).findFirst().orElseThrow();
        assertEquals("top", c003.slot());
        assertEquals("assets/tryon/thumbs/C003.webp", c003.thumbUrl());
        assertEquals(28.99, c003.origPriceUsd());
        assertEquals(18.99, c003.priceUsd());
        assertFalse(c003.custom());

        TryonWardrobeItem c062 = female.bottoms().stream()
                .filter(i -> "C062".equals(i.itemId())).findFirst().orElseThrow();
        assertEquals("bottom", c062.slot());
        assertEquals("#22252A", c062.colorHex());
        assertEquals(27.99, c062.origPriceUsd());
        assertEquals(19.99, c062.priceUsd());
        assertEquals("assets/tryon/thumbs/C062.webp", c062.thumbUrl());

        assertEquals(144, female.matrixMap().size());
        assertEquals("assets/tryon/NONE_NONE.webp", female.matrixMap().get("NONE_NONE"));
        assertEquals("assets/tryon/C003_C062.webp", female.matrixMap().get("C003_C062"));
        assertEquals("assets/tryon/C071_C081.webp", female.matrixMap().get("C071_C081"));
        assertEquals("assets/tryon/C075_C085.webp", female.matrixMap().get("C075_C085"));
        assertEquals("assets/tryon/C004_C085.webp", female.matrixMap().get("C004_C085"));
        assertEquals("assets/tryon/C074_C002.webp", female.matrixMap().get("C074_C002"));
        assertEquals("assets/tryon/C091_C101.webp", female.matrixMap().get("C091_C101"));
        assertEquals("assets/tryon/C111_C121.webp", female.matrixMap().get("C111_C121"));
        assertEquals("assets/tryon/C112_C122.webp", female.matrixMap().get("C112_C122"));
        assertTrue(female.matrixMap().values().stream().noneMatch(v -> v.startsWith("/")));

        // 2. gender=male
        MvcResult maleRes = mockMvc.perform(get("/api/tryon/wardrobe").param("gender", "male"))
                .andExpect(status().isOk())
                .andReturn();
        TryonWardrobeResponse male = objectMapper.readValue(
                maleRes.getResponse().getContentAsString(), TryonWardrobeResponse.class);
        assertEquals("male", male.gender());
        assertEquals(List.of("C013", "C014", "C018"),
                male.tops().stream().map(TryonWardrobeItem::itemId).toList());
        assertEquals(List.of("M002", "C012", "C016"),
                male.bottoms().stream().map(TryonWardrobeItem::itemId).toList());

        TryonWardrobeItem m002 = male.bottoms().stream()
                .filter(i -> "M002".equals(i.itemId())).findFirst().orElseThrow();
        assertEquals("bottom", m002.slot());
        assertEquals("#722F37", m002.colorHex());
        assertEquals(29.99, m002.origPriceUsd());
        assertEquals(22.99, m002.priceUsd());
        assertEquals("assets/tryon-male/thumbs/M002.webp", m002.thumbUrl());

        assertEquals(16, male.matrixMap().size());
        assertEquals("assets/tryon-male/NONE_NONE.webp", male.matrixMap().get("NONE_NONE"));
        assertEquals("assets/tryon-male/C018_M002.webp", male.matrixMap().get("C018_M002"));

        // 3. Invalid gender
        mockMvc.perform(get("/api/tryon/wardrobe").param("gender", "other"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_GENDER"));
        mockMvc.perform(get("/api/tryon/wardrobe").param("gender", ""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_GENDER"));
    }

    @Test
    void uploadValidationWorkerOfflineGuardAndPerGenderFiveItemQuota() throws Exception {
        byte[] png = createImageBytes("png", 24, 24);

        // 1. Invalid inputs -> 400
        mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "bad.png", "image/png", "not-png".getBytes(StandardCharsets.UTF_8)))
                        .param("name", "测试上衣")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_IMAGE"));

        mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "ok.png", "image/png", png))
                        .param("name", "价格倒挂")
                        .param("gender", "female")
                        .param("slot", "top")
                        .param("origPriceUsd", "20")
                        .param("priceUsd", "30"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PRICE"));

        // 2. Worker offline -> 503 WORKER_UNAVAILABLE, zero quota & zero disk file consumed
        healthMode.set("offline");
        mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "ok.png", "image/png", png))
                        .param("name", "离线拦截上衣")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("WORKER_UNAVAILABLE"));

        TryonWardrobeResponse afterOffline = getWardrobe("female");
        assertEquals(0, afterOffline.customCount());
        assertEquals(0L, countFilesInDir(currentStorageRoot.resolve("female").resolve("thumbs")));

        // 3. Online: default prices ($39.99 / $27.99) + custom prices + 5 item quota per gender
        healthMode.set("ok");
        List<String> femaleIds = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            var builder = multipart("/api/tryon/items")
                    .file(new MockMultipartFile("file", "top" + i + ".png", "image/png", png))
                    .param("name", "女装新品" + i)
                    .param("gender", "female")
                    .param("slot", i % 2 == 0 ? "top" : "bottom");
            if (i == 1) {
                builder.param("colorHex", "#1F5C4A")
                        .param("origPriceUsd", "68.00")
                        .param("priceUsd", "45.00");
            }
            MvcResult res = mockMvc.perform(builder)
                    .andExpect(status().isOk())
                    .andReturn();
            TryonItemUploadResponse uploaded = objectMapper.readValue(
                    res.getResponse().getContentAsString(), TryonItemUploadResponse.class);
            femaleIds.add(uploaded.itemId());
            if (i == 0) {
                assertEquals("#3A4659", uploaded.colorHex());
                assertEquals(39.99, uploaded.origPriceUsd());
                assertEquals(27.99, uploaded.priceUsd());
            } else if (i == 1) {
                assertEquals("#1F5C4A", uploaded.colorHex());
                assertEquals(68.0, uploaded.origPriceUsd());
                assertEquals(45.0, uploaded.priceUsd());
            }
            awaitTaskTerminal(uploaded.taskId(), 5000);
        }

        // 6th female item -> 409 CUSTOM_ITEM_LIMIT_EXCEEDED
        mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "top6.png", "image/png", png))
                        .param("name", "女装超限")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CUSTOM_ITEM_LIMIT_EXCEEDED"));

        // Male quota is completely independent -> succeeds
        MvcResult maleRes = mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "male.png", "image/png", png))
                        .param("name", "男装新品")
                        .param("gender", "male")
                        .param("slot", "top"))
                .andExpect(status().isOk())
                .andReturn();
        TryonItemUploadResponse maleUploaded = objectMapper.readValue(
                maleRes.getResponse().getContentAsString(), TryonItemUploadResponse.class);
        awaitTaskTerminal(maleUploaded.taskId(), 5000);

        // Delete 1 female item -> female can upload again and sequence advances monotonically
        mockMvc.perform(delete("/api/tryon/items/" + femaleIds.get(0)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deleted").value(true));

        MvcResult reUploadRes = mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "reupload.png", "image/png", png))
                        .param("name", "女装补位")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isOk())
                .andReturn();
        TryonItemUploadResponse reUploaded = objectMapper.readValue(
                reUploadRes.getResponse().getContentAsString(), TryonItemUploadResponse.class);
        awaitTaskTerminal(reUploaded.taskId(), 5000);
        assertFalse(femaleIds.contains(reUploaded.itemId()));
    }

    @Test
    void twoStageSerialExecutionGeneratesBidirectionalCombosForFemaleAndMaleWithoutConcurrency() throws Exception {
        byte[] topPng = createImageBytes("png", 24, 24);
        byte[] bottomPng = createImageBytes("png", 32, 32);
        byte[] maleTopPng = createImageBytes("png", 40, 40);
        // Use distinct valid WebP payloads that never collide with builtin solo tops (C003/C004/C008_NONE.webp)
        byte[] femaleTopSoloWebp = Files.readAllBytes(Path.of("src/main/resources/static/assets/tryon/C004_C062.webp"));
        byte[] femaleBottomSoloWebp = Files.readAllBytes(Path.of("src/main/resources/static/assets/tryon/C008_C062.webp"));
        byte[] maleTopSoloWebp = Files.readAllBytes(Path.of("src/main/resources/static/assets/tryon-male/C014_M002.webp"));
        byte[] comboWebp = Files.readAllBytes(Path.of("src/main/resources/static/assets/tryon/NONE_NONE.webp"));

        generateHandler.set(ctx -> {
            CapturedGenerateRequest req = ctx.captured();
            if (!req.hasBaseImage()) {
                if ("male".equals(req.gender())) {
                    return GenerateAction.ok(maleTopSoloWebp, 40L);
                }
                return GenerateAction.ok("top".equals(req.slot()) ? femaleTopSoloWebp : femaleBottomSoloWebp, 40L);
            }
            return GenerateAction.ok(comboWebp, 40L);
        });

        // Concurrently submit female top + female bottom to verify strict serial queue (maxConcurrent == 1)
        ExecutorService callers = Executors.newFixedThreadPool(2);
        try {
            Callable<TryonItemUploadResponse> uploadTop = () -> {
                MvcResult res = mockMvc.perform(multipart("/api/tryon/items")
                                .file(new MockMultipartFile("file", "t.png", "image/png", topPng))
                                .param("name", "新法式衬衫")
                                .param("gender", "female")
                                .param("slot", "top"))
                        .andExpect(status().isOk())
                        .andReturn();
                return objectMapper.readValue(res.getResponse().getContentAsString(), TryonItemUploadResponse.class);
            };
            Callable<TryonItemUploadResponse> uploadBottom = () -> {
                MvcResult res = mockMvc.perform(multipart("/api/tryon/items")
                                .file(new MockMultipartFile("file", "b.png", "image/png", bottomPng))
                                .param("name", "新百褶短裙")
                                .param("gender", "female")
                                .param("slot", "bottom"))
                        .andExpect(status().isOk())
                        .andReturn();
                return objectMapper.readValue(res.getResponse().getContentAsString(), TryonItemUploadResponse.class);
            };

            Future<TryonItemUploadResponse> f1 = callers.submit(uploadTop);
            Future<TryonItemUploadResponse> f2 = callers.submit(uploadBottom);
            TryonItemUploadResponse first = f1.get(5, TimeUnit.SECONDS);
            TryonItemUploadResponse second = f2.get(5, TimeUnit.SECONDS);

            TryonTaskView t1 = awaitTaskTerminal(first.taskId(), 10000);
            TryonTaskView t2 = awaitTaskTerminal(second.taskId(), 10000);

            assertEquals(TryonTaskStatus.COMPLETED, t1.status());
            assertEquals(TryonTaskStatus.COMPLETED, t2.status());
            assertEquals(1, maxConcurrent.get(), "Tryon worker must NEVER be called concurrently");

            // Assert exact multipart fields for female Stage 1 & Stage 2
            List<CapturedGenerateRequest> femaleReqs = capturedRequests.stream()
                    .filter(r -> "female".equals(r.gender()))
                    .toList();
            assertEquals(25, femaleReqs.size(), "Female top + bottom must trigger (1+11)+(1+12)=25 worker calls");

            List<CapturedGenerateRequest> femaleStage1Reqs = femaleReqs.stream()
                    .filter(r -> !r.hasBaseImage())
                    .toList();
            assertEquals(2, femaleStage1Reqs.size());
            CapturedGenerateRequest topStage1 = femaleStage1Reqs.stream()
                    .filter(r -> "top".equals(r.slot()))
                    .findFirst()
                    .orElseThrow();
            assertArrayEquals(topPng, topStage1.garmentBytes());
            assertNull(topStage1.baseBytes(), "Top Stage 1 must NOT send base_image");
            assertEquals("true", topStage1.transparentBg());

            CapturedGenerateRequest bottomStage1 = femaleStage1Reqs.stream()
                    .filter(r -> "bottom".equals(r.slot()))
                    .findFirst()
                    .orElseThrow();
            assertArrayEquals(bottomPng, bottomStage1.garmentBytes());
            assertNull(bottomStage1.baseBytes(), "Bottom Stage 1 must NOT send base_image");
            assertEquals("true", bottomStage1.transparentBg());

            List<CapturedGenerateRequest> femaleStage2Reqs = femaleReqs.stream()
                    .filter(CapturedGenerateRequest::hasBaseImage)
                    .toList();
            assertEquals(23, femaleStage2Reqs.size());

            List<String> femaleBuiltinTopIds = List.of(
                    "C004", "C008", "C003", "C071", "C072", "C073", "C074", "C075", "C091", "C111", "C112");
            List<String> femaleBuiltinBottomIds = List.of(
                    "C002", "C006", "C062", "C081", "C082", "C083", "C084", "C085", "C101", "C121", "C122");
            List<byte[]> femaleBuiltinTopSolos = new ArrayList<>();
            for (String tid : femaleBuiltinTopIds) {
                femaleBuiltinTopSolos.add(Files.readAllBytes(
                        Path.of("src/main/resources/static/assets/tryon/" + tid + "_NONE.webp")));
            }
            List<byte[]> femaleBuiltinBottomSolos = new ArrayList<>();
            for (String bid : femaleBuiltinBottomIds) {
                femaleBuiltinBottomSolos.add(Files.readAllBytes(
                        Path.of("src/main/resources/static/assets/tryon/NONE_" + bid + ".webp")));
            }

            // New top Stage 2 calls: slot="top", garment_image == topPng, base_image == NONE_{bottomId}.webp
            List<CapturedGenerateRequest> topStage2Reqs = femaleStage2Reqs.stream()
                    .filter(r -> "top".equals(r.slot()) && Arrays.equals(topPng, r.garmentBytes()))
                    .toList();
            // New bottom Stage 2 calls: slot="bottom", garment_image == bottomPng, base_image == {topId}_NONE.webp
            List<CapturedGenerateRequest> bottomStage2Reqs = femaleStage2Reqs.stream()
                    .filter(r -> "bottom".equals(r.slot()) && Arrays.equals(bottomPng, r.garmentBytes()))
                    .toList();

            assertEquals(23, topStage2Reqs.size() + bottomStage2Reqs.size(),
                    "Every female Stage 2 call must belong to either top or bottom upload");
            assertTrue(topStage2Reqs.size() >= 11 && topStage2Reqs.size() <= 12,
                    "Expected 11 or 12 top Stage 2 calls, got " + topStage2Reqs.size());
            assertTrue(bottomStage2Reqs.size() >= 11 && bottomStage2Reqs.size() <= 12,
                    "Expected 11 or 12 bottom Stage 2 calls, got " + bottomStage2Reqs.size());

            for (CapturedGenerateRequest req : topStage2Reqs) {
                boolean matchesBuiltinBottom = femaleBuiltinBottomSolos.stream()
                        .anyMatch(solo -> Arrays.equals(solo, req.baseBytes()));
                boolean matchesCustomBottom = Arrays.equals(femaleBottomSoloWebp, req.baseBytes());
                assertTrue(matchesBuiltinBottom || matchesCustomBottom,
                        "Top Stage 2 base_image must be NONE_{bottomId}.webp");
            }
            for (byte[] expectedBottomSolo : femaleBuiltinBottomSolos) {
                assertTrue(topStage2Reqs.stream().anyMatch(r -> Arrays.equals(expectedBottomSolo, r.baseBytes())),
                        "Every builtin female bottom solo NONE_{bottomId}.webp must be used as top Stage 2 base_image");
            }

            for (CapturedGenerateRequest req : bottomStage2Reqs) {
                boolean matchesBuiltinTop = femaleBuiltinTopSolos.stream()
                        .anyMatch(solo -> Arrays.equals(solo, req.baseBytes()));
                boolean matchesCustomTop = Arrays.equals(femaleTopSoloWebp, req.baseBytes());
                assertTrue(matchesBuiltinTop || matchesCustomTop,
                        "Bottom Stage 2 base_image must be {topId}_NONE.webp");
            }
            for (byte[] expectedTopSolo : femaleBuiltinTopSolos) {
                assertTrue(bottomStage2Reqs.stream().anyMatch(r -> Arrays.equals(expectedTopSolo, r.baseBytes())),
                        "Every builtin female top solo {topId}_NONE.webp must be used as bottom Stage 2 base_image");
            }

            long topMutualComboCount = topStage2Reqs.stream()
                    .filter(r -> Arrays.equals(femaleBottomSoloWebp, r.baseBytes()))
                    .count();
            long bottomMutualComboCount = bottomStage2Reqs.stream()
                    .filter(r -> Arrays.equals(femaleTopSoloWebp, r.baseBytes()))
                    .count();
            long mutualCustomComboCount = topMutualComboCount + bottomMutualComboCount;
            assertEquals(1L, mutualCustomComboCount,
                    "Custom top + custom bottom combo must be generated exactly once");
            assertEquals(topStage2Reqs.size() == 12 ? 1L : 0L, topMutualComboCount);
            assertEquals(bottomStage2Reqs.size() == 12 ? 1L : 0L, bottomMutualComboCount);

            TryonWardrobeResponse female = getWardrobe("female");
            assertEquals(12, female.tops().size());
            assertEquals(12, female.bottoms().size());
            // (1 NONE + 12 tops) * (1 NONE + 12 bottoms) = 169 matrix entries
            assertEquals(169, female.matrixMap().size());

            String topId = first.itemId();
            String bottomId = second.itemId();
            assertEquals("/runtime-assets/tryon/female/" + topId + "_NONE.webp",
                    female.matrixMap().get(topId + "_NONE"));
            assertEquals("/runtime-assets/tryon/female/NONE_" + bottomId + ".webp",
                    female.matrixMap().get("NONE_" + bottomId));
            assertEquals("/runtime-assets/tryon/female/" + topId + "_" + bottomId + ".webp",
                    female.matrixMap().get(topId + "_" + bottomId));

            // Runtime asset HTTP serving works for Stage 1 previewUrl
            assertEquals("/runtime-assets/tryon/female/" + topId + "_NONE.webp", t1.previewUrl());
            mockMvc.perform(get(t1.previewUrl()))
                    .andExpect(status().isOk());

            // Male top + bottom workflow
            MvcResult maleTopRes = mockMvc.perform(multipart("/api/tryon/items")
                            .file(new MockMultipartFile("file", "mt.png", "image/png", maleTopPng))
                            .param("name", "男装新夹克")
                            .param("gender", "male")
                            .param("slot", "top"))
                    .andExpect(status().isOk())
                    .andReturn();
            TryonItemUploadResponse maleTop = objectMapper.readValue(
                    maleTopRes.getResponse().getContentAsString(), TryonItemUploadResponse.class);
            assertEquals(TryonTaskStatus.COMPLETED, awaitTaskTerminal(maleTop.taskId(), 10000).status());

            List<CapturedGenerateRequest> maleReqs = capturedRequests.stream()
                    .filter(r -> "male".equals(r.gender()))
                    .toList();
            assertEquals(4, maleReqs.size());
            CapturedGenerateRequest maleStage1 = maleReqs.get(0);
            assertEquals("top", maleStage1.slot());
            assertNull(maleStage1.baseBytes());
            assertArrayEquals(maleTopPng, maleStage1.garmentBytes());
            List<String> maleBuiltinBottomIds = List.of("M002", "C012", "C016");
            for (int i = 1; i < maleReqs.size(); i++) {
                String expectedBottomId = maleBuiltinBottomIds.get(i - 1);
                byte[] expectedBottomSolo = Files.readAllBytes(
                        Path.of("src/main/resources/static/assets/tryon-male/NONE_" + expectedBottomId + ".webp"));
                assertEquals("top", maleReqs.get(i).slot());
                assertArrayEquals(maleTopPng, maleReqs.get(i).garmentBytes());
                assertArrayEquals(expectedBottomSolo, maleReqs.get(i).baseBytes(),
                        "Male top Stage 2 must use NONE_" + expectedBottomId + ".webp as base_image");
            }

            TryonWardrobeResponse male = getWardrobe("male");
            assertEquals(4, male.tops().size());
            assertEquals(20, male.matrixMap().size());
            assertEquals("/runtime-assets/tryon/male/" + maleTop.itemId() + "_M002.webp",
                    male.matrixMap().get(maleTop.itemId() + "_M002"));
        } finally {
            callers.shutdownNow();
        }
    }

    @Test
    void taskLookupValidationAndWorkerFailuresConvergeToFailedWithoutPollutingWardrobe() throws Exception {
        byte[] png = createImageBytes("png", 24, 24);

        mockMvc.perform(get("/api/tryon/tasks/nonexistent_task_1"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("TASK_NOT_FOUND"));
        mockMvc.perform(get("/api/tryon/tasks/bad!task"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAM"));

        // 1. Stage 1 failure -> FAILED
        generateHandler.set(ctx -> GenerateAction.error(
                503, "{\"code\":\"MODEL_BUSY\",\"message\":\"stage1 failed\"}"));
        MvcResult stage1FailUpload = mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "f1.png", "image/png", png))
                        .param("name", "Stage1失败上衣")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isOk())
                .andReturn();
        TryonItemUploadResponse up1 = objectMapper.readValue(
                stage1FailUpload.getResponse().getContentAsString(), TryonItemUploadResponse.class);

        TryonTaskView view1 = awaitTaskTerminal(up1.taskId(), 5000);
        assertEquals(TryonTaskStatus.FAILED, view1.status());
        assertNotNull(view1.error());
        assertTrue(view1.error().contains("stage1 failed"));

        // 2. Stage 2 failure (1st call succeeds, 2nd call fails) -> FAILED (must not stay BASE_READY)
        generateCallCount.set(0);
        generateHandler.set(ctx -> ctx.callSeq() == 1
                ? GenerateAction.ok(sampleWebpBytes, 0L)
                : GenerateAction.error(503, "{\"code\":\"STAGE2_FAIL\",\"message\":\"stage2 failed\"}"));
        MvcResult stage2FailUpload = mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "f2.png", "image/png", png))
                        .param("name", "Stage2失败下装")
                        .param("gender", "female")
                        .param("slot", "bottom"))
                .andExpect(status().isOk())
                .andReturn();
        TryonItemUploadResponse up2 = objectMapper.readValue(
                stage2FailUpload.getResponse().getContentAsString(), TryonItemUploadResponse.class);

        TryonTaskView view2 = awaitTaskTerminal(up2.taskId(), 5000);
        assertEquals(TryonTaskStatus.FAILED, view2.status());
        assertTrue(view2.error().contains("stage2 failed"));

        TryonWardrobeResponse female = getWardrobe("female");
        assertEquals(2, female.customCount());
        assertEquals(11, female.tops().size(), "FAILED items must NOT enter tops[]");
        assertEquals(11, female.bottoms().size(), "FAILED items must NOT enter bottoms[]");
        assertEquals(144, female.matrixMap().size(), "FAILED items must NOT enter matrixMap");
    }

    @Test
    void inFlightDeleteCancelsImmediatelyPreventsZombieWritesAndCleansOnlyTargetItemFiles() throws Exception {
        byte[] png = createImageBytes("png", 24, 24);

        // Upload surviving item A first
        MvcResult keepRes = mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "keep.png", "image/png", png))
                        .param("name", "保留商品A")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isOk())
                .andReturn();
        TryonItemUploadResponse itemA = objectMapper.readValue(
                keepRes.getResponse().getContentAsString(), TryonItemUploadResponse.class);
        assertEquals(TryonTaskStatus.COMPLETED, awaitTaskTerminal(itemA.taskId(), 5000).status());

        // Block item B during Stage 2 on worker
        CountDownLatch stage2Entered = new CountDownLatch(1);
        CountDownLatch releaseStage2 = new CountDownLatch(1);
        generateCallCount.set(0);
        generateHandler.set(ctx -> {
            if (ctx.callSeq() == 2) {
                stage2Entered.countDown();
                try {
                    releaseStage2.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
            }
            return GenerateAction.ok(sampleWebpBytes, 0L);
        });

        MvcResult targetRes = mockMvc.perform(multipart("/api/tryon/items")
                        .file(new MockMultipartFile("file", "del.png", "image/png", png))
                        .param("name", "待删商品B")
                        .param("gender", "female")
                        .param("slot", "top"))
                .andExpect(status().isOk())
                .andReturn();
        TryonItemUploadResponse itemB = objectMapper.readValue(
                targetRes.getResponse().getContentAsString(), TryonItemUploadResponse.class);

        assertTrue(stage2Entered.await(5, TimeUnit.SECONDS), "Worker must reach Stage 2 of item B");

        // Concurrent DELETE while worker HTTP call is blocked -> must return immediately (<1s)
        long t0 = System.currentTimeMillis();
        MvcResult delRes = mockMvc.perform(delete("/api/tryon/items/" + itemB.itemId()))
                .andExpect(status().isOk())
                .andReturn();
        long deleteElapsed = System.currentTimeMillis() - t0;
        assertTrue(deleteElapsed < 1000L, "DELETE must not block on worker HTTP call: " + deleteElapsed + "ms");

        TryonDeleteResponse deleted = objectMapper.readValue(
                delRes.getResponse().getContentAsString(), TryonDeleteResponse.class);
        assertTrue(deleted.deleted());
        assertEquals(itemB.itemId(), deleted.itemId());
        assertEquals(itemB.taskId(), deleted.cancelledTaskId());
        assertTrue(deleted.removedFiles() >= 2, "Must remove thumb and solo webp");

        // Release worker response and give serial executor time to observe cancellation and exit
        releaseStage2.countDown();
        Thread.sleep(250L);

        // Zero zombie write-backs: item B is absent from wardrobe, meta file, and disk; item A stays intact
        TryonWardrobeResponse wardrobe = getWardrobe("female");
        assertEquals(1, wardrobe.customCount());
        assertEquals(List.of(itemA.itemId()),
                wardrobe.customItems().stream().map(c -> c.itemId()).toList());
        assertTrue(wardrobe.tops().stream().anyMatch(i -> itemA.itemId().equals(i.itemId())));
        assertTrue(wardrobe.tops().stream().noneMatch(i -> itemB.itemId().equals(i.itemId())));
        assertTrue(wardrobe.matrixMap().keySet().stream().noneMatch(k -> k.contains(itemB.itemId())));

        Path femaleDir = currentStorageRoot.resolve("female");
        try (Stream<Path> files = Files.walk(femaleDir)) {
            List<String> leftoverForB = files
                    .filter(Files::isRegularFile)
                    .map(p -> p.getFileName().toString())
                    .filter(name -> name.contains(itemB.itemId()))
                    .toList();
            assertTrue(leftoverForB.isEmpty(), "Zombie files left on disk for deleted item: " + leftoverForB);
        }
        assertTrue(Files.isRegularFile(femaleDir.resolve(itemA.itemId() + "_NONE.webp")));

        String metaJson = Files.readString(currentStorageRoot.resolve("wardrobe-meta.json"), StandardCharsets.UTF_8);
        assertFalse(metaJson.contains(itemB.itemId()));
        assertTrue(metaJson.contains(itemA.itemId()));

        // Deleting built-in or missing item -> 404 ITEM_NOT_FOUND
        mockMvc.perform(delete("/api/tryon/items/C004"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"));
        mockMvc.perform(delete("/api/tryon/items/U9999"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ITEM_NOT_FOUND"));
    }

    @Test
    void wardrobeMetaPersistsMonotonicSequenceAndHealsStaleOrValidItemsOnRestart() throws Exception {
        byte[] png = createImageBytes("png", 24, 24);
        Path femaleDir = currentStorageRoot.resolve("female");
        Path thumbsDir = femaleDir.resolve("thumbs");
        Files.createDirectories(thumbsDir);

        // Prepare synthetic restart state on disk:
        // U201: GENERATING_BASE without solo file -> heal to FAILED
        Files.write(thumbsDir.resolve("U201.png"), png);
        // U202: BASE_READY without solo file -> heal to FAILED
        Files.write(thumbsDir.resolve("U202.png"), png);
        // U203: BASE_READY with solo file -> keep BASE_READY & visible in wardrobe
        Files.write(thumbsDir.resolve("U203.png"), png);
        Files.write(femaleDir.resolve("U203_NONE.webp"), sampleWebpBytes);
        // U204: GENERATING_BASE with solo + all 11 builtin combos -> heal to COMPLETED
        Files.write(thumbsDir.resolve("U204.png"), png);
        Files.write(femaleDir.resolve("U204_NONE.webp"), sampleWebpBytes);
        for (String bid : List.of("C002", "C006", "C062", "C081", "C082", "C083", "C084", "C085", "C101", "C121", "C122")) {
            Files.write(femaleDir.resolve("U204_" + bid + ".webp"), sampleWebpBytes);
        }

        WardrobeMetaStore seed = new WardrobeMetaStore(205, List.of(
                new CustomItemMeta("U201", "female", "top", "断电中上衣", "#3A4659", 39.99, 27.99,
                        "U201.png", "2026-12-17T00:00:00Z", "GENERATING_BASE"),
                new CustomItemMeta("U202", "female", "bottom", "缺失单穿下装", "#3A4659", 39.99, 27.99,
                        "U202.png", "2026-12-17T00:00:01Z", "BASE_READY"),
                new CustomItemMeta("U203", "female", "top", "可用半成品上衣", "#1F5C4A", 49.00, 35.00,
                        "U203.png", "2026-12-17T00:00:02Z", "BASE_READY"),
                new CustomItemMeta("U204", "female", "top", "已全图自愈上衣", "#722F37", 39.99, 27.99,
                        "U204.png", "2026-12-17T00:00:03Z", "GENERATING_BASE")
        ));
        Files.writeString(currentStorageRoot.resolve("wardrobe-meta.json"),
                objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(seed),
                StandardCharsets.UTF_8);

        TryonWardrobeService restarted = new TryonWardrobeService(
                currentStorageRoot.toString(), 5, dataCatalogService, pathValidator, tryonWorkerClient, objectMapper);
        try {
            restarted.init();

            TryonWardrobeResponse healed = restarted.getWardrobe("female");
            assertEquals(4, healed.customCount());

            var statusById = healed.customItems().stream()
                    .collect(java.util.stream.Collectors.toMap(c -> c.itemId(), c -> c.status()));
            assertEquals(TryonTaskStatus.FAILED, statusById.get("U201"));
            assertEquals(TryonTaskStatus.FAILED, statusById.get("U202"));
            assertEquals(TryonTaskStatus.BASE_READY, statusById.get("U203"));
            assertEquals(TryonTaskStatus.COMPLETED, statusById.get("U204"));

            List<String> topIds = healed.tops().stream().map(TryonWardrobeItem::itemId).toList();
            assertFalse(topIds.contains("U201"));
            assertTrue(topIds.contains("U203"));
            assertTrue(topIds.contains("U204"));
            assertFalse(healed.bottoms().stream().map(TryonWardrobeItem::itemId).anyMatch("U202"::equals));

            // Restored task preview endpoint is queryable
            String u203TaskId = healed.customItems().stream()
                    .filter(c -> "U203".equals(c.itemId())).findFirst().orElseThrow().taskId();
            TryonTaskView restoredTask = restarted.getTask(u203TaskId);
            assertEquals(TryonTaskStatus.BASE_READY, restoredTask.status());
            assertEquals("/runtime-assets/tryon/female/U203_NONE.webp", restoredTask.previewUrl());

            // Healed statuses persisted back to wardrobe-meta.json
            WardrobeMetaStore persisted = objectMapper.readValue(
                    Files.readString(currentStorageRoot.resolve("wardrobe-meta.json"), StandardCharsets.UTF_8),
                    WardrobeMetaStore.class);
            assertEquals("FAILED", persisted.items().stream()
                    .filter(i -> "U201".equals(i.itemId())).findFirst().orElseThrow().lastTaskStatus());
            assertEquals("COMPLETED", persisted.items().stream()
                    .filter(i -> "U204".equals(i.itemId())).findFirst().orElseThrow().lastTaskStatus());

            // Delete U204 & upload new item -> nextSequence must stay >= 205 (never regress)
            restarted.deleteItem("U204");
            TryonItemUploadResponse nextUpload = restarted.uploadItem(
                    new MockMultipartFile("file", "next.png", "image/png", png),
                    "重启续号上衣", "female", "top", null, null, null);
            assertEquals("U205", nextUpload.itemId());
            awaitTaskTerminalOnService(restarted, nextUpload.taskId(), 5000);
        } finally {
            restarted.shutdown();
        }
    }

    @Test
    void offlineWorkerDoesNotAffectWardrobeOrExistingDrawAndActivityEndpoints() throws Exception {
        healthMode.set("offline");

        mockMvc.perform(get("/api/tryon/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(false))
                .andExpect(jsonPath("$.status").value("offline"));

        mockMvc.perform(get("/api/tryon/wardrobe").param("gender", "female"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tops.length()").value(11))
                .andExpect(jsonPath("$.bottoms.length()").value(11));

        mockMvc.perform(get("/api/outfits"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0));

        mockMvc.perform(get("/api/catalog"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0));

        mockMvc.perform(post("/api/draw")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("bad_request"))
                .andExpect(jsonPath("$.code").doesNotExist());
    }

    @Test
    void corruptBlankOrNullWardrobeMetaHealsSafelyOnStartupAndPreservesDiskSequence() throws Exception {
        byte[] png = createImageBytes("png", 24, 24);
        List<String> corruptContents = List.of(
                "{\"nextSequence\": 105, \"items\": [{\"itemId\":",
                "   \n\t  ",
                "null"
        );

        for (int i = 0; i < corruptContents.size(); i++) {
            Path isolatedRoot = tempRoot.resolve("corrupt-case-" + i + "-" + UUID.randomUUID().toString().substring(0, 6));
            Path femaleThumbs = isolatedRoot.resolve("female").resolve("thumbs");
            Path maleDir = isolatedRoot.resolve("male");
            Files.createDirectories(femaleThumbs);
            Files.createDirectories(maleDir);
            Files.write(femaleThumbs.resolve("U105.png"), png);
            Files.write(maleDir.resolve("U105_NONE.webp"), sampleWebpBytes);

            Path metaFile = isolatedRoot.resolve("wardrobe-meta.json");
            Files.writeString(metaFile, corruptContents.get(i), StandardCharsets.UTF_8);

            TryonWardrobeService restarted = new TryonWardrobeService(
                    isolatedRoot.toString(), 5, dataCatalogService, pathValidator, tryonWorkerClient, objectMapper);
            try {
                assertDoesNotThrow(restarted::init, "Corrupt wardrobe-meta case " + i + " must not crash startup");

                List<Path> backups;
                try (Stream<Path> s = Files.list(isolatedRoot)) {
                    backups = s.filter(p -> p.getFileName().toString().startsWith("wardrobe-meta.json.corrupt."))
                            .toList();
                }
                assertEquals(1, backups.size(), "Corrupt wardrobe-meta.json must be backed up for case " + i);

                assertTrue(Files.isRegularFile(metaFile), "Clean wardrobe-meta.json must be recreated");
                WardrobeMetaStore cleanStore = objectMapper.readValue(
                        Files.readString(metaFile, StandardCharsets.UTF_8), WardrobeMetaStore.class);
                assertNotNull(cleanStore);
                assertTrue(cleanStore.items().isEmpty());
                assertTrue(cleanStore.nextSequence() >= 106,
                        "Disk U105 files must advance nextSequence >= 106, got " + cleanStore.nextSequence());

                TryonItemUploadResponse nextUpload = restarted.uploadItem(
                        new MockMultipartFile("file", "next.png", "image/png", png),
                        "自愈后新品" + i, "female", "top", null, null, null);
                assertEquals("U106", nextUpload.itemId());
                awaitTaskTerminalOnService(restarted, nextUpload.taskId(), 5000);
            } finally {
                restarted.shutdown();
            }
        }

        // Verify invalid prices in valid JSON are normalized back to default $39.99 / $27.99
        Path priceHealRoot = tempRoot.resolve("price-heal-" + UUID.randomUUID().toString().substring(0, 6));
        Path priceThumbs = priceHealRoot.resolve("female").resolve("thumbs");
        Files.createDirectories(priceThumbs);
        Files.write(priceThumbs.resolve("U101.png"), png);
        Files.write(priceHealRoot.resolve("female").resolve("U101_NONE.webp"), sampleWebpBytes);
        WardrobeMetaStore badPriceStore = new WardrobeMetaStore(102, List.of(
                new CustomItemMeta("U101", "female", "top", "异常价格商品", "#3A4659",
                        10.0, 50.0, "U101.png", "2026-12-17T00:00:00Z", "BASE_READY")
        ));
        Files.writeString(priceHealRoot.resolve("wardrobe-meta.json"),
                objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(badPriceStore),
                StandardCharsets.UTF_8);

        TryonWardrobeService priceService = new TryonWardrobeService(
                priceHealRoot.toString(), 5, dataCatalogService, pathValidator, tryonWorkerClient, objectMapper);
        try {
            priceService.init();
            TryonWardrobeResponse wardrobe = priceService.getWardrobe("female");
            assertEquals(1, wardrobe.customCount());
            assertEquals(39.99, wardrobe.customItems().get(0).origPriceUsd());
            assertEquals(27.99, wardrobe.customItems().get(0).priceUsd());

            WardrobeMetaStore persisted = objectMapper.readValue(
                    Files.readString(priceHealRoot.resolve("wardrobe-meta.json"), StandardCharsets.UTF_8),
                    WardrobeMetaStore.class);
            assertEquals(39.99, persisted.items().get(0).origPriceUsd());
            assertEquals(27.99, persisted.items().get(0).priceUsd());
        } finally {
            priceService.shutdown();
        }
    }

    @Test
    void restartHealingConvergesMultiItemIncompleteStateIndependentlyOfIterationOrder() throws Exception {
        byte[] png = createImageBytes("png", 24, 24);
        List<List<CustomItemMeta>> orders = List.of(
                List.of(
                        new CustomItemMeta("U101", "female", "top", "中断上衣", "#3A4659", 39.99, 27.99,
                                "U101.png", "2026-12-17T00:00:00Z", "GENERATING_BASE"),
                        new CustomItemMeta("U102", "female", "bottom", "中断下装", "#1F5C4A", 49.99, 32.99,
                                "U102.png", "2026-12-17T00:00:01Z", "GENERATING_BASE")
                ),
                List.of(
                        new CustomItemMeta("U102", "female", "bottom", "中断下装", "#1F5C4A", 49.99, 32.99,
                                "U102.png", "2026-12-17T00:00:01Z", "GENERATING_BASE"),
                        new CustomItemMeta("U101", "female", "top", "中断上衣", "#3A4659", 39.99, 27.99,
                                "U101.png", "2026-12-17T00:00:00Z", "GENERATING_BASE")
                )
        );

        for (int idx = 0; idx < orders.size(); idx++) {
            Path root = tempRoot.resolve("order-heal-" + idx + "-" + UUID.randomUUID().toString().substring(0, 6));
            Path femaleDir = root.resolve("female");
            Path thumbsDir = femaleDir.resolve("thumbs");
            Files.createDirectories(thumbsDir);

            // U101 (top): solo + 11 builtin combos; U102 (bottom): solo + 11 builtin combos; missing U101_U102.webp
            Files.write(thumbsDir.resolve("U101.png"), png);
            Files.write(femaleDir.resolve("U101_NONE.webp"), sampleWebpBytes);
            for (String bid : List.of("C002", "C006", "C062", "C081", "C082", "C083", "C084", "C085", "C101", "C121", "C122")) {
                Files.write(femaleDir.resolve("U101_" + bid + ".webp"), sampleWebpBytes);
            }

            Files.write(thumbsDir.resolve("U102.png"), png);
            Files.write(femaleDir.resolve("NONE_U102.webp"), sampleWebpBytes);
            for (String tid : List.of("C004", "C008", "C003", "C071", "C072", "C073", "C074", "C075", "C091", "C111", "C112")) {
                Files.write(femaleDir.resolve(tid + "_U102.webp"), sampleWebpBytes);
            }

            WardrobeMetaStore seed = new WardrobeMetaStore(103, orders.get(idx));
            Files.writeString(root.resolve("wardrobe-meta.json"),
                    objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(seed),
                    StandardCharsets.UTF_8);

            TryonWardrobeService restarted = new TryonWardrobeService(
                    root.toString(), 5, dataCatalogService, pathValidator, tryonWorkerClient, objectMapper);
            try {
                restarted.init();
                TryonWardrobeResponse wardrobe = restarted.getWardrobe("female");
                assertEquals(2, wardrobe.customCount());

                var itemById = wardrobe.customItems().stream()
                        .collect(java.util.stream.Collectors.toMap(c -> c.itemId(), c -> c));
                for (String id : List.of("U101", "U102")) {
                    var itemView = itemById.get(id);
                    assertNotNull(itemView);
                    assertEquals(TryonTaskStatus.BASE_READY, itemView.status(),
                            "Order " + idx + " item " + id + " must converge to BASE_READY, not COMPLETED");
                    assertEquals(12, itemView.progressDone());
                    assertEquals(13, itemView.progressTotal());

                    TryonTaskView taskView = restarted.getTask(itemView.taskId());
                    assertEquals(TryonTaskStatus.BASE_READY, taskView.status());
                    assertEquals(12, taskView.progressDone());
                    assertEquals(13, taskView.progressTotal());
                }

                WardrobeMetaStore persisted = objectMapper.readValue(
                        Files.readString(root.resolve("wardrobe-meta.json"), StandardCharsets.UTF_8),
                        WardrobeMetaStore.class);
                assertTrue(persisted.items().stream().allMatch(m -> "BASE_READY".equals(m.lastTaskStatus())));
            } finally {
                restarted.shutdown();
            }
        }
    }

    @Test
    void uploadAfterShutdownThrowsServiceUnavailableWithoutPersistingOrLeavingFiles() throws Exception {
        byte[] png = createImageBytes("png", 24, 24);
        Path isolatedRoot = tempRoot.resolve("shutdown-guard-" + UUID.randomUUID().toString().substring(0, 6));
        TryonWardrobeService service = new TryonWardrobeService(
                isolatedRoot.toString(), 5, dataCatalogService, pathValidator, tryonWorkerClient, objectMapper);
        service.init();
        service.shutdown();

        TryonApiException ex = assertThrows(TryonApiException.class, () -> service.uploadItem(
                new MockMultipartFile("file", "x.png", "image/png", png),
                "停机拒绝测试", "female", "top", null, null, null));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, ex.getStatus());
        assertEquals("SERVICE_SHUTTING_DOWN", ex.getCode());
        assertEquals(0L, countFilesInDir(isolatedRoot.resolve("female").resolve("thumbs")));
        assertEquals(0, service.getWardrobe("female").customCount());
    }

    private TryonWardrobeResponse getWardrobe(String gender) throws Exception {
        MvcResult res = mockMvc.perform(get("/api/tryon/wardrobe").param("gender", gender))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(res.getResponse().getContentAsString(), TryonWardrobeResponse.class);
    }

    private TryonTaskView awaitTaskTerminal(String taskId, long timeoutMs) throws Exception {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            MvcResult res = mockMvc.perform(get("/api/tryon/tasks/" + taskId))
                    .andExpect(status().isOk())
                    .andReturn();
            TryonTaskView view = objectMapper.readValue(res.getResponse().getContentAsString(), TryonTaskView.class);
            if (view.status() == TryonTaskStatus.COMPLETED
                    || view.status() == TryonTaskStatus.FAILED
                    || view.status() == TryonTaskStatus.CANCELLED) {
                return view;
            }
            Thread.sleep(25L);
        }
        fail("Timed out waiting for task " + taskId);
        return null;
    }

    private static TryonTaskView awaitTaskTerminalOnService(TryonWardrobeService service, String taskId, long timeoutMs)
            throws InterruptedException {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            TryonTaskView view = service.getTask(taskId);
            if (view.status() == TryonTaskStatus.COMPLETED
                    || view.status() == TryonTaskStatus.FAILED
                    || view.status() == TryonTaskStatus.CANCELLED) {
                return view;
            }
            Thread.sleep(25L);
        }
        fail("Timed out waiting for task " + taskId);
        return null;
    }

    private static long countFilesInDir(Path dir) throws IOException {
        if (!Files.isDirectory(dir)) {
            return 0L;
        }
        try (Stream<Path> s = Files.list(dir)) {
            return s.filter(Files::isRegularFile).count();
        }
    }

    private static byte[] createImageBytes(String format, int width, int height) throws IOException {
        BufferedImage img = new BufferedImage(width, height,
                "png".equals(format) ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.DARK_GRAY);
        g.fillRect(0, 0, width, height);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(img, format, out));
        return out.toByteArray();
    }

    private static CapturedGenerateRequest parseMultipartRequest(int callSeq, String contentType, byte[] body) {
        Map<String, String> textFields = new LinkedHashMap<>();
        Map<String, byte[]> fileFields = new LinkedHashMap<>();
        if (contentType != null && body != null) {
            Matcher boundaryMatcher = Pattern.compile("boundary=([^;\\s]+)").matcher(contentType);
            if (boundaryMatcher.find()) {
                String boundary = boundaryMatcher.group(1).replace("\"", "");
                byte[] delimiter = ("--" + boundary).getBytes(StandardCharsets.ISO_8859_1);
                byte[] headerSep = new byte[] {'\r', '\n', '\r', '\n'};
                Pattern namePattern = Pattern.compile("name=\"([^\"]+)\"");
                Pattern filenamePattern = Pattern.compile("filename=\"([^\"]+)\"");

                int pos = indexOfBytes(body, delimiter, 0);
                while (pos >= 0) {
                    int afterDelim = pos + delimiter.length;
                    if (afterDelim + 1 < body.length && body[afterDelim] == '-' && body[afterDelim + 1] == '-') {
                        break;
                    }
                    if (afterDelim + 1 >= body.length || body[afterDelim] != '\r' || body[afterDelim + 1] != '\n') {
                        break;
                    }
                    int partStart = afterDelim + 2;
                    int nextDelim = indexOfBytes(body, delimiter, partStart);
                    if (nextDelim < 0) {
                        break;
                    }
                    int partEnd = nextDelim - 2; // strip trailing \r\n before --boundary
                    int headerEnd = indexOfBytes(body, headerSep, partStart);
                    if (headerEnd >= partStart && headerEnd < partEnd) {
                        String headers = new String(body, partStart, headerEnd - partStart, StandardCharsets.UTF_8);
                        byte[] partData = Arrays.copyOfRange(body, headerEnd + 4, partEnd);
                        Matcher nameM = namePattern.matcher(headers);
                        if (nameM.find()) {
                            String fieldName = nameM.group(1);
                            if (filenamePattern.matcher(headers).find()) {
                                fileFields.put(fieldName, partData);
                            } else {
                                textFields.put(fieldName, new String(partData, StandardCharsets.UTF_8));
                            }
                        }
                    }
                    pos = nextDelim;
                }
            }
        }
        return new CapturedGenerateRequest(
                callSeq,
                textFields.get("gender"),
                textFields.get("slot"),
                textFields.get("transparent_bg"),
                fileFields.get("garment_image"),
                fileFields.get("base_image")
        );
    }

    private static int indexOfBytes(byte[] haystack, byte[] needle, int fromIndex) {
        if (needle.length == 0 || haystack.length < needle.length) {
            return -1;
        }
        int limit = haystack.length - needle.length;
        for (int i = Math.max(0, fromIndex); i <= limit; i++) {
            boolean match = true;
            for (int j = 0; j < needle.length; j++) {
                if (haystack[i + j] != needle[j]) {
                    match = false;
                    break;
                }
            }
            if (match) {
                return i;
            }
        }
        return -1;
    }

    private record CapturedGenerateRequest(
            int callSeq,
            String gender,
            String slot,
            String transparentBg,
            byte[] garmentBytes,
            byte[] baseBytes) {
        boolean hasBaseImage() {
            return baseBytes != null && baseBytes.length > 0;
        }
    }

    private record GenerateContext(int callSeq, String rawBody, CapturedGenerateRequest captured) {
    }

    private record GenerateAction(int status, byte[] body, long delayMs) {
        static GenerateAction ok(byte[] webp, long delayMs) {
            return new GenerateAction(200, webp, delayMs);
        }

        static GenerateAction error(int status, String json) {
            return new GenerateAction(status, json.getBytes(StandardCharsets.UTF_8), 0L);
        }
    }
}
