package com.o4.ootd;

import com.o4.ootd.config.TryonExceptionHandler.TryonValidationException;
import com.o4.ootd.config.TryonExceptionHandler.TryonWorkerException;
import com.o4.ootd.model.TryonModels.CustomItemMeta;
import com.o4.ootd.model.TryonModels.TryonCustomItemView;
import com.o4.ootd.model.TryonModels.TryonHealthResponse;
import com.o4.ootd.model.TryonModels.TryonTaskStatus;
import com.o4.ootd.model.TryonModels.TryonTaskView;
import com.o4.ootd.model.TryonModels.TryonWardrobeItem;
import com.o4.ootd.model.TryonModels.TryonWardrobeResponse;
import com.o4.ootd.model.TryonModels.ValidatedImage;
import com.o4.ootd.model.TryonModels.ValidatedPrice;
import com.o4.ootd.model.TryonModels.WardrobeMetaStore;
import com.o4.ootd.model.TryonModels.WorkerGenerateResult;
import com.o4.ootd.model.TryonModels.WorkerHealthPayload;
import com.o4.ootd.service.TryonPathValidator;
import com.o4.ootd.service.TryonWorkerClient;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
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
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class TryonM1FoundationTests {

    @TempDir
    static Path tempRoot;

    private static Path tempStorageRoot;
    private static HttpServer sharedMockWorker;
    private static final AtomicReference<String> healthMode = new AtomicReference<>("ok");

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws IOException {
        tempStorageRoot = tempRoot.resolve("tryon-storage");
        Files.createDirectories(tempStorageRoot);
        if (sharedMockWorker == null) {
            sharedMockWorker = startSharedHealthServer();
        }
        registry.add("tryon.storage.root", () -> tempStorageRoot.toString());
        registry.add("tryon.worker.base-url", () -> "http://127.0.0.1:" + sharedMockWorker.getAddress().getPort());
    }

    private static HttpServer startSharedHealthServer() throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/health", exchange -> {
            String mode = healthMode.get();
            if ("slow".equals(mode)) {
                try {
                    Thread.sleep(600);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
            }
            byte[] body;
            int status;
            if ("error".equals(mode)) {
                status = 500;
                body = "{\"status\":\"error\"}".getBytes(StandardCharsets.UTF_8);
            } else {
                status = 200;
                body = """
                        {"status":"ok","provider":"mock","gpu":"mock-cpu","readyGenders":["female","male"]}
                        """.trim().getBytes(StandardCharsets.UTF_8);
            }
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(body);
            }
        });
        server.start();
        return server;
    }

    @AfterAll
    static void tearDownSharedServer() {
        if (sharedMockWorker != null) {
            sharedMockWorker.stop(0);
            sharedMockWorker = null;
        }
    }

    @LocalServerPort
    private int port;

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private TryonPathValidator validator;

    @Value("${tryon.worker.health-timeout-ms}")
    private long configuredHealthTimeoutMs;

    @Value("${tryon.worker.generate-timeout-ms}")
    private long configuredGenerateTimeoutMs;

    @Value("${tryon.wardrobe.max-custom-items-per-gender}")
    private int configuredMaxCustomItems;

    @Value("${spring.servlet.multipart.max-file-size}")
    private String configuredMaxFileSize;

    @Value("${spring.servlet.multipart.max-request-size}")
    private String configuredMaxRequestSize;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build();
        healthMode.set("ok");
    }

    @Test
    void configDefaultsAndOverridesAreBoundCorrectly() {
        assertEquals(3000L, configuredHealthTimeoutMs);
        assertEquals(240000L, configuredGenerateTimeoutMs);
        assertEquals(5, configuredMaxCustomItems);
        assertEquals("6MB", configuredMaxFileSize);
        assertEquals("6MB", configuredMaxRequestSize);
    }

    @Test
    void runtimeAssetsServeTempDirFilesAndBlockPathTraversal() throws Exception {
        byte[] sampleWebp = Files.readAllBytes(Path.of("src/main/resources/static/assets/tryon/NONE_NONE.webp"));
        byte[] samplePng = createImageBytes("png", 16, 16);

        Path femaleDir = tempStorageRoot.resolve("female");
        Path thumbsDir = femaleDir.resolve("thumbs");
        Files.createDirectories(thumbsDir);
        Files.write(femaleDir.resolve("U101_NONE.webp"), sampleWebp);
        Files.write(thumbsDir.resolve("U101.png"), samplePng);
        Files.writeString(tempRoot.resolve("secret.txt"), "TOP_SECRET_DO_NOT_LEAK", StandardCharsets.UTF_8);

        MvcResult webpRes = mockMvc.perform(get("/runtime-assets/tryon/female/U101_NONE.webp"))
                .andExpect(status().isOk())
                .andReturn();
        assertArrayEquals(sampleWebp, webpRes.getResponse().getContentAsByteArray());

        MvcResult pngRes = mockMvc.perform(get("/runtime-assets/tryon/female/thumbs/U101.png"))
                .andExpect(status().isOk())
                .andReturn();
        assertArrayEquals(samplePng, pngRes.getResponse().getContentAsByteArray());

        mockMvc.perform(options("/runtime-assets/tryon/female/U101_NONE.webp")
                        .header("Origin", "http://127.0.0.1:3000")
                        .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://127.0.0.1:3000"));

        for (String traversalUri : List.of(
                "/runtime-assets/tryon/../secret.txt",
                "/runtime-assets/tryon/female/../../secret.txt",
                "/runtime-assets/tryon/%2e%2e/secret.txt"
        )) {
            MvcResult res = mockMvc.perform(get(traversalUri)).andReturn();
            int status = res.getResponse().getStatus();
            assertTrue(status == 400 || status == 404, "Expected 400/404 for " + traversalUri + ", got " + status);
            assertFalse(res.getResponse().getContentAsString().contains("TOP_SECRET_DO_NOT_LEAK"));
        }
    }

    @Test
    void pathValidatorEnforcesWhitelistsPricesPathsAndRealImageFormatsIncludingWebp() throws Exception {
        // gender & slot
        assertEquals("female", validator.validateGender("female"));
        assertEquals("male", validator.validateGender(" MALE "));
        assertEquals("top", validator.validateSlot("top"));
        assertEquals("bottom", validator.validateSlot(" Bottom "));
        assertEquals("INVALID_GENDER", assertThrows(TryonValidationException.class,
                () -> validator.validateGender("other")).getCode());
        assertEquals("INVALID_GENDER", assertThrows(TryonValidationException.class,
                () -> validator.validateGender("../female")).getCode());
        assertEquals("INVALID_GENDER", assertThrows(TryonValidationException.class,
                () -> validator.validateGender("   ")).getCode());
        assertEquals("INVALID_SLOT", assertThrows(TryonValidationException.class,
                () -> validator.validateSlot("dress")).getCode());
        assertEquals("INVALID_SLOT", assertThrows(TryonValidationException.class,
                () -> validator.validateSlot(null)).getCode());

        // itemId & taskId
        assertEquals("U101", validator.validateItemId("U101"));
        assertEquals("a".repeat(32), validator.validateItemId("a".repeat(32)));
        assertThrows(TryonValidationException.class, () -> validator.validateItemId("a".repeat(33)));
        assertThrows(TryonValidationException.class, () -> validator.validateItemId("U101/.."));
        assertThrows(TryonValidationException.class, () -> validator.validateItemId("U101 "));
        assertEquals("task_U101_1", validator.validateTaskId("task_U101_1"));
        assertEquals("t".repeat(64), validator.validateTaskId("t".repeat(64)));
        assertThrows(TryonValidationException.class, () -> validator.validateTaskId("t".repeat(65)));
        assertThrows(TryonValidationException.class, () -> validator.validateTaskId("../task"));

        // name & colorHex
        assertEquals("法式针织开衫", validator.validateName("  法式针织开衫  "));
        assertEquals("x".repeat(60), validator.validateName("x".repeat(60)));
        assertThrows(TryonValidationException.class, () -> validator.validateName("   "));
        assertThrows(TryonValidationException.class, () -> validator.validateName("x".repeat(61)));
        assertEquals("#3A4659", validator.validateColorHex(null));
        assertEquals("#3A4659", validator.validateColorHex("  "));
        assertEquals("#1F5C4A", validator.validateColorHex(" #1f5c4a "));
        assertThrows(TryonValidationException.class, () -> validator.validateColorHex("1F5C4A"));
        assertThrows(TryonValidationException.class, () -> validator.validateColorHex("#12345"));
        assertThrows(TryonValidationException.class, () -> validator.validateColorHex("#GGGGGG"));

        // prices
        assertEquals(new ValidatedPrice(39.99, 27.99), validator.validatePrices(null, " "));
        assertEquals(new ValidatedPrice(50.0, 27.99), validator.validatePrices("50", null));
        assertEquals(new ValidatedPrice(19.99, 19.99), validator.validatePrices("19.99", null));
        assertEquals(new ValidatedPrice(39.99, 20.0), validator.validatePrices(null, "20"));
        assertEquals(new ValidatedPrice(30.0, 25.55), validator.validatePrices("29.995", "25.554"));
        assertEquals("INVALID_PRICE", assertThrows(TryonValidationException.class,
                () -> validator.validatePrices(null, "45")).getCode());
        assertEquals("INVALID_PRICE", assertThrows(TryonValidationException.class,
                () -> validator.validatePrices("20", "25")).getCode());
        for (String badPrice : List.of("0", "-1", "abc", "0.001", "NaN", "1e5")) {
            assertEquals("INVALID_PRICE", assertThrows(TryonValidationException.class,
                    () -> validator.validatePrices(badPrice, "1")).getCode());
        }

        // resolveSafePath
        Path resolved = validator.resolveSafePath(tempStorageRoot, "female", "U101_NONE.webp");
        assertTrue(resolved.startsWith(tempStorageRoot.toAbsolutePath().normalize()));
        assertThrows(TryonValidationException.class, () -> validator.resolveSafePath(tempStorageRoot, "..", "secret.txt"));
        assertThrows(TryonValidationException.class, () -> validator.resolveSafePath(tempStorageRoot, "female/../../secret"));
        assertThrows(TryonValidationException.class, () -> validator.resolveSafePath(tempStorageRoot, "female\\..\\secret"));
        assertThrows(TryonValidationException.class, () -> validator.resolveSafePath(tempStorageRoot, ""));

        // images: real PNG, real JPEG, real repo WebP, synthetic VP8L/VP8X WebP
        ValidatedImage png = validator.validateImage(new MockMultipartFile(
                "file", "top.png", "image/png", createImageBytes("png", 32, 32)));
        assertEquals(".png", png.extension());
        assertEquals("image/png", png.contentType());

        ValidatedImage jpg = validator.validateImage(new MockMultipartFile(
                "file", "top.jpg", "image/jpeg", createImageBytes("jpg", 32, 32)));
        assertEquals(".jpg", jpg.extension());
        assertEquals("image/jpeg", jpg.contentType());

        byte[] realWebpBytes = Files.readAllBytes(Path.of("src/main/resources/static/assets/tryon/NONE_NONE.webp"));
        ValidatedImage realWebp = validator.validateImage(new MockMultipartFile(
                "file", "mannequin.webp", "image/webp", realWebpBytes));
        assertEquals(".webp", realWebp.extension());
        assertEquals("image/webp", realWebp.contentType());

        ValidatedImage vp8lWebp = validator.validateImageBytes(createMinimalVp8lWebp(16, 24));
        assertEquals(".webp", vp8lWebp.extension());

        ValidatedImage vp8xWebp = validator.validateImageBytes(createMinimalVp8xWebp(64, 96));
        assertEquals(".webp", vp8xWebp.extension());

        // invalid & oversized images
        assertEquals("INVALID_IMAGE", assertThrows(TryonValidationException.class,
                () -> validator.validateImage(new MockMultipartFile("file", "empty.png", "image/png", new byte[0]))).getCode());
        assertEquals("INVALID_IMAGE", assertThrows(TryonValidationException.class,
                () -> validator.validateImageBytes("not-an-image".getBytes(StandardCharsets.UTF_8))).getCode());
        assertEquals("INVALID_IMAGE", assertThrows(TryonValidationException.class,
                () -> validator.validateImageBytes(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x00, 0x01})).getCode());
        assertEquals("INVALID_IMAGE", assertThrows(TryonValidationException.class,
                () -> validator.validateImageBytes("RIFF\u0010\u0000\u0000\u0000WEBPgarbage!".getBytes(StandardCharsets.ISO_8859_1))).getCode());

        byte[] over5Mb = new byte[TryonPathValidator.MAX_IMAGE_BYTES + 1];
        assertEquals("FILE_TOO_LARGE", assertThrows(TryonValidationException.class,
                () -> validator.validateImageBytes(over5Mb)).getCode());
    }

    @Test
    void multipartLimit6MbReturnsFlatJsonAndDoesNotAffectDrawOrActivityControllers() throws Exception {
        // 1. Real > 6MB multipart request over HTTP -> Tomcat + DispatcherServlet.checkMultipart -> 413 FILE_TOO_LARGE
        String boundary = "----TestOver6MbBoundary";
        byte[] prefix = ("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"big.bin\"\r\nContent-Type: application/octet-stream\r\n\r\n")
                .getBytes(StandardCharsets.UTF_8);
        byte[] payload = new byte[6 * 1024 * 1024 + 4096];
        byte[] suffix = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8);
        ByteArrayOutputStream baos = new ByteArrayOutputStream(prefix.length + payload.length + suffix.length);
        baos.write(prefix);
        baos.write(payload);
        baos.write(suffix);

        HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        HttpRequest over6MbReq = HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:" + port + "/api/tryon/health"))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(baos.toByteArray()))
                .build();
        HttpResponse<String> over6MbResp = client.send(over6MbReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        assertEquals(413, over6MbResp.statusCode());
        JsonNode errJson = objectMapper.readTree(over6MbResp.body());
        assertEquals("FILE_TOO_LARGE", errJson.path("code").asString());
        assertFalse(errJson.path("message").asString("").isBlank());
        assertFalse(errJson.has("status"));
        assertFalse(errJson.has("title"));

        // 2. Malformed multipart request -> 400 INVALID_MULTIPART
        HttpRequest malformedReq = HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:" + port + "/api/tryon/health"))
                .header("Content-Type", "multipart/form-data")
                .POST(HttpRequest.BodyPublishers.ofString("not-multipart"))
                .build();
        HttpResponse<String> malformedResp = client.send(malformedReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        assertEquals(400, malformedResp.statusCode());
        JsonNode malformedJson = objectMapper.readTree(malformedResp.body());
        assertEquals("INVALID_MULTIPART", malformedJson.path("code").asString());

        // 3. DrawController & ActivityController remain 100% isolated
        mockMvc.perform(post("/api/draw")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("bad_request"))
                .andExpect(jsonPath("$.code").doesNotExist());

        mockMvc.perform(post("/api/ai/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"prompt\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40001));

        mockMvc.perform(get("/api/activities/non_existent_activity"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(40003));
    }

    @Test
    void healthEndpointAndWorkerClientHandleOnlineOfflineTimeoutsMultipartAndErrors() throws Exception {
        // 1. Controller /api/tryon/health online (flat JSON)
        MvcResult onlineRes = mockMvc.perform(get("/api/tryon/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(true))
                .andExpect(jsonPath("$.status").value("ok"))
                .andExpect(jsonPath("$.provider").value("mock"))
                .andExpect(jsonPath("$.readyGenders[0]").value("female"))
                .andExpect(jsonPath("$.readyGenders[1]").value("male"))
                .andExpect(jsonPath("$.data").doesNotExist())
                .andReturn();
        assertTrue(objectMapper.readTree(onlineRes.getResponse().getContentAsString()).path("available").asBoolean());

        // 2. Controller /api/tryon/health degraded on worker 500
        healthMode.set("error");
        mockMvc.perform(get("/api/tryon/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(false))
                .andExpect(jsonPath("$.status").value("offline"));

        // 3. Dedicated mock server for TryonWorkerClient unit contract & timeouts
        AtomicInteger generateDelayMs = new AtomicInteger(0);
        AtomicInteger generateHttpStatus = new AtomicInteger(200);
        AtomicReference<String> lastGenerateBody = new AtomicReference<>("");
        byte[] validWebp = Files.readAllBytes(Path.of("src/main/resources/static/assets/tryon/NONE_NONE.webp"));

        HttpServer worker = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        worker.createContext("/v1/health", exchange -> {
            try {
                Thread.sleep(600);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            byte[] b = "{\"status\":\"ok\",\"provider\":\"mock\",\"gpu\":\"none\",\"readyGenders\":[\"female\"]}"
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, b.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(b);
            }
        });
        worker.createContext("/v1/tryon/generate", exchange -> {
            byte[] reqBytes = exchange.getRequestBody().readAllBytes();
            lastGenerateBody.set(new String(reqBytes, StandardCharsets.ISO_8859_1));
            int delay = generateDelayMs.get();
            if (delay > 0) {
                try {
                    Thread.sleep(delay);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
            }
            int st = generateHttpStatus.get();
            if (st == 200) {
                exchange.getResponseHeaders().add("Content-Type", "image/webp");
                exchange.getResponseHeaders().add("X-Tryon-Provider", "mock-v1");
                exchange.getResponseHeaders().add("X-Tryon-Elapsed-Ms", "42");
                exchange.sendResponseHeaders(200, validWebp.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(validWebp);
                }
            } else if (st == 400) {
                byte[] err = "{\"code\":\"INVALID_IMAGE\",\"message\":\"bad garment\"}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(400, err.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(err);
                }
            } else {
                byte[] err = "{\"code\":\"PROVIDER_NOT_READY\",\"message\":\"model warming\"}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(503, err.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(err);
                }
            }
        });
        worker.start();

        try {
            String workerUrl = "http://127.0.0.1:" + worker.getAddress().getPort();
            TryonWorkerClient fastHealthSlowGenerate = new TryonWorkerClient(workerUrl, 200L, 1500L, objectMapper);

            // Health times out fast (200ms vs 600ms) -> graceful offline
            long t0 = System.currentTimeMillis();
            var timedOutHealth = fastHealthSlowGenerate.checkHealth();
            long elapsed = System.currentTimeMillis() - t0;
            assertFalse(timedOutHealth.available());
            assertEquals("offline", timedOutHealth.status());
            assertTrue(elapsed < 1000L, "Health timeout took too long: " + elapsed);

            // Offline closed port -> graceful offline
            int closedPort = findFreePort();
            TryonWorkerClient offlineClient = new TryonWorkerClient("http://127.0.0.1:" + closedPort, 300L, 1500L, objectMapper);
            assertFalse(offlineClient.checkHealth().available());

            // Stage 1 generate (NO base_image part) + slow delay 450ms > healthTimeoutMs(200) -> MUST succeed!
            ValidatedImage garment = validator.validateImageBytes(createImageBytes("png", 16, 16));
            generateDelayMs.set(450);
            generateHttpStatus.set(200);
            WorkerGenerateResult stage1 = fastHealthSlowGenerate.generate("female", "top", garment, null, true);
            assertArrayEquals(validWebp, stage1.webpBytes());
            assertEquals("mock-v1", stage1.provider());
            assertEquals(42L, stage1.elapsedMs());
            String stage1Raw = lastGenerateBody.get();
            assertTrue(stage1Raw.contains("name=\"gender\""));
            assertTrue(stage1Raw.contains("name=\"slot\""));
            assertTrue(stage1Raw.contains("name=\"transparent_bg\""));
            assertTrue(stage1Raw.contains("name=\"garment_image\""));
            assertFalse(stage1Raw.contains("name=\"base_image\""), "Stage 1 must NOT send empty base_image part");

            // Stage 2 generate (WITH base_image part)
            generateDelayMs.set(0);
            WorkerGenerateResult stage2 = fastHealthSlowGenerate.generate("female", "top", garment, validWebp, true);
            assertArrayEquals(validWebp, stage2.webpBytes());
            assertTrue(lastGenerateBody.get().contains("name=\"base_image\""));

            // Worker 400 & 503 JSON error parsing
            generateHttpStatus.set(400);
            TryonWorkerException ex400 = assertThrows(TryonWorkerException.class,
                    () -> fastHealthSlowGenerate.generate("female", "top", garment, null, true));
            assertEquals(400, ex400.getWorkerStatusCode());
            assertEquals("INVALID_IMAGE", ex400.getCode());
            assertEquals("bad garment", ex400.getMessage());

            generateHttpStatus.set(503);
            TryonWorkerException ex503 = assertThrows(TryonWorkerException.class,
                    () -> fastHealthSlowGenerate.generate("female", "top", garment, null, true));
            assertEquals(503, ex503.getWorkerStatusCode());
            assertEquals("PROVIDER_NOT_READY", ex503.getCode());

            // Generate timeout exceeded (1800ms > 1500ms)
            generateHttpStatus.set(200);
            generateDelayMs.set(1800);
            TryonWorkerException exTimeout = assertThrows(TryonWorkerException.class,
                    () -> fastHealthSlowGenerate.generate("female", "top", garment, null, true));
            assertEquals("WORKER_TIMEOUT", exTimeout.getCode());
        } finally {
            worker.stop(0);
        }
    }

    @Test
    void jackson3SerializesTryonModelsAndPreservesNullErrorFields() {
        TryonTaskView taskView = new TryonTaskView(
                "task_U101_1", "U101", "female", "top",
                TryonTaskStatus.BASE_READY, 1, 4,
                "/runtime-assets/tryon/female/U101_NONE.webp", null
        );
        String taskJson = objectMapper.writeValueAsString(taskView);
        JsonNode taskNode = objectMapper.readTree(taskJson);
        assertTrue(taskNode.has("error"));
        assertTrue(taskNode.get("error").isNull());
        assertEquals("BASE_READY", taskNode.path("status").asString());

        TryonCustomItemView customView = new TryonCustomItemView(
                "U101", "测试上衣", "female", "top", "#3A4659", 39.99, 27.99,
                "/runtime-assets/tryon/female/thumbs/U101.png",
                "task_U101_1", TryonTaskStatus.GENERATING_BASE, 0, 4, null, null
        );
        JsonNode customNode = objectMapper.readTree(objectMapper.writeValueAsString(customView));
        assertTrue(customNode.has("error"));
        assertTrue(customNode.get("error").isNull());

        TryonWardrobeResponse wardrobe = new TryonWardrobeResponse(
                "female", 5, 1,
                List.of(new TryonWardrobeItem(
                        "U101", "测试上衣", "Custom Top", "TOP", "top", "female",
                        "Custom", "#3A4659", 39.99, 27.99,
                        "/runtime-assets/tryon/female/thumbs/U101.png", true, TryonTaskStatus.COMPLETED
                )),
                List.of(),
                List.of(customView),
                Map.of("U101_NONE", "/runtime-assets/tryon/female/U101_NONE.webp")
        );
        TryonWardrobeResponse roundTrip = objectMapper.readValue(
                objectMapper.writeValueAsString(wardrobe), TryonWardrobeResponse.class);
        assertEquals("female", roundTrip.gender());
        assertEquals(1, roundTrip.tops().size());
        assertEquals(39.99, roundTrip.tops().get(0).origPriceUsd());

        WardrobeMetaStore store = objectMapper.readValue(
                objectMapper.writeValueAsString(new WardrobeMetaStore(1, List.of(
                        new CustomItemMeta("U101", "female", "top", "测试上衣", "#3A4659", 39.99, 27.99,
                                "U101.png", "2026-12-17T00:00:00Z", "COMPLETED")
                ))),
                WardrobeMetaStore.class
        );
        assertEquals(101, store.nextSequence());
        assertEquals(1, store.items().size());
    }

    @Test
    void stalledResponseBodyAfter200HeadersTimesOutWithinConfiguredBounds() throws Exception {
        ValidatedImage garment = validator.validateImageBytes(createImageBytes("png", 16, 16));
        byte[] validWebp = Files.readAllBytes(Path.of("src/main/resources/static/assets/tryon/NONE_NONE.webp"));

        // 1. ServerSocket stalls AFTER sending 200 OK headers for /v1/health
        try (ServerSocket healthSocket = new ServerSocket(0)) {
            Thread serverThread = startStalledBodyServer(
                    healthSocket,
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{\"status\":".getBytes(StandardCharsets.UTF_8),
                    3000L
            );
            try {
                TryonWorkerClient client = new TryonWorkerClient(
                        "http://127.0.0.1:" + healthSocket.getLocalPort(), 300L, 1000L, objectMapper);
                long start = System.currentTimeMillis();
                TryonHealthResponse resp = client.checkHealth();
                long elapsed = System.currentTimeMillis() - start;
                assertFalse(resp.available());
                assertEquals("offline", resp.status());
                assertTrue(elapsed < 1200L, "Stalled health body exceeded timeout bound: " + elapsed + "ms");
            } finally {
                serverThread.interrupt();
            }
        }

        // 2. ServerSocket stalls AFTER sending 200 OK headers + "RIFF" for /v1/tryon/generate
        try (ServerSocket genSocket = new ServerSocket(0)) {
            Thread serverThread = startStalledBodyServer(
                    genSocket,
                    "HTTP/1.1 200 OK\r\nContent-Type: image/webp\r\nContent-Length: 100\r\n\r\nRIFF".getBytes(StandardCharsets.UTF_8),
                    3000L
            );
            try {
                TryonWorkerClient client = new TryonWorkerClient(
                        "http://127.0.0.1:" + genSocket.getLocalPort(), 300L, 400L, objectMapper);
                long start = System.currentTimeMillis();
                TryonWorkerException ex = assertThrows(TryonWorkerException.class,
                        () -> client.generate("female", "top", garment, null, true));
                long elapsed = System.currentTimeMillis() - start;
                assertEquals("WORKER_TIMEOUT", ex.getCode());
                assertEquals(HttpStatus.GATEWAY_TIMEOUT, ex.getStatus());
                assertTrue(elapsed < 1200L, "Stalled generate body exceeded timeout bound: " + elapsed + "ms");
            } finally {
                serverThread.interrupt();
            }
        }

        // 3. Generate rejects 200 OK missing Content-Type header (even when body is valid WebP)
        try (ServerSocket missingCtSocket = new ServerSocket(0)) {
            byte[] headerBytes = ("HTTP/1.1 200 OK\r\nContent-Length: " + validWebp.length + "\r\nConnection: close\r\n\r\n")
                    .getBytes(StandardCharsets.US_ASCII);
            ByteArrayOutputStream full = new ByteArrayOutputStream(headerBytes.length + validWebp.length);
            full.write(headerBytes);
            full.write(validWebp);
            Thread serverThread = startStalledBodyServer(missingCtSocket, full.toByteArray(), 0L);
            try {
                TryonWorkerClient client = new TryonWorkerClient(
                        "http://127.0.0.1:" + missingCtSocket.getLocalPort(), 300L, 1500L, objectMapper);
                TryonWorkerException ex = assertThrows(TryonWorkerException.class,
                        () -> client.generate("female", "top", garment, null, true));
                assertEquals("INVALID_WORKER_RESPONSE", ex.getCode());
                assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatus());
            } finally {
                serverThread.interrupt();
            }
        }

        // 4. writeFilePart rejects CR/LF in filename/contentType to prevent multipart header injection
        TryonWorkerClient client = new TryonWorkerClient("http://127.0.0.1:8091", 300L, 1500L, objectMapper);
        ValidatedImage injectedExt = new ValidatedImage(garment.bytes(), ".png\r\nX-Injected: evil", "image/png");
        assertThrows(IllegalArgumentException.class,
                () -> client.generate("female", "top", injectedExt, null, true));
        ValidatedImage injectedCt = new ValidatedImage(garment.bytes(), ".png", "image/png\r\nX-Injected: evil");
        assertThrows(IllegalArgumentException.class,
                () -> client.generate("female", "top", injectedCt, null, true));
    }

    @Test
    void validatorAndStaticHandlerHardenPathsControlCharsWebpAndSymlinkJunctions() throws Exception {
        // 1. resolveSafePath rejects "." and Windows invalid chars ("a.webp:ads") as TryonValidationException (400)
        assertEquals("INVALID_PATH", assertThrows(TryonValidationException.class,
                () -> validator.resolveSafePath(tempStorageRoot, "female", ".")).getCode());
        assertEquals("INVALID_PATH", assertThrows(TryonValidationException.class,
                () -> validator.resolveSafePath(tempStorageRoot, "female", "a.webp:ads")).getCode());
        Path notCreatedRoot = tempRoot.resolve("not-yet-created-storage");
        Path nonExistentTarget = validator.resolveSafePath(notCreatedRoot, "female", "U101_NONE.webp");
        assertTrue(nonExistentTarget.startsWith(notCreatedRoot.toAbsolutePath().normalize()));

        // 2. WebP self-inconsistent container length: riffSize=12 vs chunkSize=10
        byte[] inconsistentWebp = createMinimalVp8xWebp(64, 96);
        writeUint32LE(inconsistentWebp, 4, 12L);
        assertFalse(TryonPathValidator.isValidWebpBytes(inconsistentWebp));
        assertEquals("INVALID_IMAGE", assertThrows(TryonValidationException.class,
                () -> validator.validateImageBytes(inconsistentWebp)).getCode());

        // 3. Reject \0, \r, \n control chars before trim() in gender/slot/name/colorHex/prices
        for (String badGender : List.of("female\0", "female\n", "male\r\n", "\n")) {
            assertEquals("INVALID_GENDER", assertThrows(TryonValidationException.class,
                    () -> validator.validateGender(badGender)).getCode());
        }
        for (String badSlot : List.of("top\0", "bottom\n", "top\r", "\n")) {
            assertEquals("INVALID_SLOT", assertThrows(TryonValidationException.class,
                    () -> validator.validateSlot(badSlot)).getCode());
        }
        for (String badName : List.of("shirt\0", "shirt\n", "shirt\r\n")) {
            assertEquals("INVALID_PARAM", assertThrows(TryonValidationException.class,
                    () -> validator.validateName(badName)).getCode());
        }
        for (String badHex : List.of("#3A4659\0", "#3A4659\n", "#3A4659\r", "\n")) {
            assertEquals("INVALID_PARAM", assertThrows(TryonValidationException.class,
                    () -> validator.validateColorHex(badHex)).getCode());
        }
        for (String badPrice : List.of("27.99\0", "27.99\n", "27.99\r", "\n")) {
            assertEquals("INVALID_PRICE", assertThrows(TryonValidationException.class,
                    () -> validator.validatePrices(badPrice, null)).getCode());
            assertEquals("INVALID_PRICE", assertThrows(TryonValidationException.class,
                    () -> validator.validatePrices(null, badPrice)).getCode());
        }

        // 4. Symlink / Windows Directory Junction traversal defense in both resolveSafePath and /runtime-assets/tryon/**
        Path outsideDir = tempRoot.resolve("outside-secret-dir");
        Files.createDirectories(outsideDir);
        Path outsideFile = outsideDir.resolve("outside.txt");
        Files.writeString(outsideFile, "SECRET_OUTSIDE_DATA", StandardCharsets.UTF_8);

        Path linkPath = tempStorageRoot.resolve("junction_out");
        boolean linkCreated = false;
        try {
            if (System.getProperty("os.name").toLowerCase(Locale.ROOT).contains("win")) {
                Process p = new ProcessBuilder("cmd", "/c", "mklink", "/J", linkPath.toString(), outsideDir.toString())
                        .redirectErrorStream(true)
                        .start();
                linkCreated = (p.waitFor() == 0) && Files.exists(linkPath);
            } else {
                try {
                    Files.createSymbolicLink(linkPath, outsideDir);
                    linkCreated = true;
                } catch (UnsupportedOperationException | IOException ignored) {
                    linkCreated = false;
                }
            }
            if (linkCreated) {
                assertEquals("INVALID_PATH", assertThrows(TryonValidationException.class,
                        () -> validator.resolveSafePath(tempStorageRoot, "junction_out", "outside.txt")).getCode());
                MvcResult linkRes = mockMvc.perform(get("/runtime-assets/tryon/junction_out/outside.txt")).andReturn();
                int status = linkRes.getResponse().getStatus();
                assertTrue(status == 403 || status == 404, "Expected 403/404 for junction traversal, got " + status);
                assertFalse(linkRes.getResponse().getContentAsString().contains("SECRET_OUTSIDE_DATA"));
            }
        } finally {
            if (linkCreated) {
                Files.deleteIfExists(linkPath);
                assertTrue(Files.exists(outsideFile), "Deleting junction/symlink must not delete target files");
            }
        }
    }

    @Test
    void tryonModelsFilterNullCollectionElementsWithoutNpe() {
        TryonHealthResponse health = new TryonHealthResponse(
                true, "ok", "mock", "none", Arrays.asList("female", null, "male"), "ok");
        assertEquals(List.of("female", "male"), health.readyGenders());

        WorkerHealthPayload payload = objectMapper.readValue(
                "{\"status\":\"ok\",\"provider\":\"mock\",\"gpu\":\"none\",\"readyGenders\":[\"female\",null]}",
                WorkerHealthPayload.class);
        assertEquals(List.of("female"), payload.readyGenders());

        WardrobeMetaStore metaStore = objectMapper.readValue(
                "{\"nextSequence\":101,\"items\":[null]}",
                WardrobeMetaStore.class);
        assertTrue(metaStore.items().isEmpty());

        Map<String, String> dirtyMap = new HashMap<>();
        dirtyMap.put("NONE_NONE", "assets/tryon/NONE_NONE.webp");
        dirtyMap.put("BROKEN", null);
        dirtyMap.put(null, "ignored");
        TryonWardrobeResponse wardrobe = new TryonWardrobeResponse(
                "female", 5, 0,
                Arrays.asList((TryonWardrobeItem) null),
                Arrays.asList((TryonWardrobeItem) null),
                Arrays.asList((TryonCustomItemView) null),
                dirtyMap);
        assertTrue(wardrobe.tops().isEmpty());
        assertTrue(wardrobe.bottoms().isEmpty());
        assertTrue(wardrobe.customItems().isEmpty());
        assertEquals(Map.of("NONE_NONE", "assets/tryon/NONE_NONE.webp"), wardrobe.matrixMap());
    }

    private static Thread startStalledBodyServer(ServerSocket serverSocket, byte[] partialResponse, long stallMs) {
        Thread thread = new Thread(() -> {
            try (Socket client = serverSocket.accept()) {
                InputStream in = client.getInputStream();
                ByteArrayOutputStream headerBuf = new ByteArrayOutputStream();
                int b;
                while ((b = in.read()) != -1) {
                    headerBuf.write(b);
                    byte[] arr = headerBuf.toByteArray();
                    int len = arr.length;
                    if (len >= 4 && arr[len - 4] == '\r' && arr[len - 3] == '\n'
                            && arr[len - 2] == '\r' && arr[len - 1] == '\n') {
                        break;
                    }
                }
                String headers = headerBuf.toString(StandardCharsets.ISO_8859_1);
                int contentLength = 0;
                for (String line : headers.split("\r\n")) {
                    if (line.toLowerCase(Locale.ROOT).startsWith("content-length:")) {
                        contentLength = Integer.parseInt(line.substring("content-length:".length()).trim());
                    }
                }
                int remaining = contentLength;
                byte[] sink = new byte[4096];
                while (remaining > 0) {
                    int n = in.read(sink, 0, Math.min(sink.length, remaining));
                    if (n < 0) {
                        break;
                    }
                    remaining -= n;
                }
                OutputStream out = client.getOutputStream();
                out.write(partialResponse);
                out.flush();
                if (stallMs > 0) {
                    Thread.sleep(stallMs);
                }
            } catch (Exception ignored) {
                // Socket closed or interrupted during cleanup
            }
        });
        thread.setDaemon(true);
        thread.start();
        return thread;
    }

    private static int findFreePort() throws IOException {
        try (ServerSocket socket = new ServerSocket(0)) {
            return socket.getLocalPort();
        }
    }

    private static byte[] createImageBytes(String format, int width, int height) throws IOException {
        BufferedImage img = new BufferedImage(width, height,
                "png".equals(format) ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.BLUE);
        g.fillRect(0, 0, width, height);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(img, format, out));
        return out.toByteArray();
    }

    private static byte[] createMinimalVp8lWebp(int width, int height) {
        int riffSize = 4 + 8 + 5;
        long packed = ((long) (width - 1) & 0x3FFFL) | (((long) (height - 1) & 0x3FFFL) << 14);
        byte[] b = new byte[8 + riffSize + 1]; // 26 bytes, chunk size 5 (padded to 6 in RIFF if odd, +8=26)
        b[0] = 'R'; b[1] = 'I'; b[2] = 'F'; b[3] = 'F';
        writeUint32LE(b, 4, riffSize);
        b[8] = 'W'; b[9] = 'E'; b[10] = 'B'; b[11] = 'P';
        b[12] = 'V'; b[13] = 'P'; b[14] = '8'; b[15] = 'L';
        writeUint32LE(b, 16, 5);
        b[20] = 0x2F;
        writeUint32LE(b, 21, packed);
        return b;
    }

    private static byte[] createMinimalVp8xWebp(int width, int height) {
        int riffSize = 4 + 8 + 10;
        byte[] b = new byte[8 + riffSize]; // 30 bytes
        b[0] = 'R'; b[1] = 'I'; b[2] = 'F'; b[3] = 'F';
        writeUint32LE(b, 4, riffSize);
        b[8] = 'W'; b[9] = 'E'; b[10] = 'B'; b[11] = 'P';
        b[12] = 'V'; b[13] = 'P'; b[14] = '8'; b[15] = 'X';
        writeUint32LE(b, 16, 10);
        b[20] = 0x10; // alpha flag
        writeUint24LE(b, 24, width - 1);
        writeUint24LE(b, 27, height - 1);
        return b;
    }

    private static void writeUint32LE(byte[] b, int offset, long val) {
        b[offset] = (byte) (val & 0xFF);
        b[offset + 1] = (byte) ((val >>> 8) & 0xFF);
        b[offset + 2] = (byte) ((val >>> 16) & 0xFF);
        b[offset + 3] = (byte) ((val >>> 24) & 0xFF);
    }

    private static void writeUint24LE(byte[] b, int offset, int val) {
        b[offset] = (byte) (val & 0xFF);
        b[offset + 1] = (byte) ((val >>> 8) & 0xFF);
        b[offset + 2] = (byte) ((val >>> 16) & 0xFF);
    }
}
