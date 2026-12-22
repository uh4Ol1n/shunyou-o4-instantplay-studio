// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 火山方舟豆包 Seedream 5.0 图像生成直连客户端（纯 Java HttpClient，无需 Python Worker）。
 * 安全规范：严禁硬编码或打印 API Key；按「请求头内存 Key -> 系统环境变量 ARK_API_KEY -> 本地 .env.local」顺序解析。
 */
@Service
public class SeedreamTryonClient {

    private static final Logger log = LoggerFactory.getLogger(SeedreamTryonClient.class);

    public static final String DEFAULT_ENDPOINT = "https://ark.cn-beijing.volces.com/api/v3/images/generations";
    public static final String DEFAULT_MODEL = "doubao-seedream-5-0-flash-260915";
    public static final String DEFAULT_SIZE = "1664x2496";

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final String defaultEndpoint;
    private final String defaultModel;
    private final String configuredApiKey;
    private final String imageSize;
    private final Duration requestTimeout;

    public SeedreamTryonClient(
            ObjectMapper objectMapper,
            @Value("${tryon.seedream.endpoint:" + DEFAULT_ENDPOINT + "}") String endpoint,
            @Value("${tryon.seedream.model:" + DEFAULT_MODEL + "}") String model,
            @Value("${tryon.seedream.api-key:}") String apiKey,
            @Value("${tryon.seedream.size:" + DEFAULT_SIZE + "}") String size,
            @Value("${tryon.seedream.timeout-sec:75}") long timeoutSec) {
        this.objectMapper = objectMapper;
        this.defaultEndpoint = (endpoint == null || endpoint.isBlank()) ? DEFAULT_ENDPOINT : endpoint.trim();
        this.defaultModel = (model == null || model.isBlank()) ? DEFAULT_MODEL : model.trim();
        this.configuredApiKey = apiKey == null ? "" : apiKey.trim();
        this.imageSize = (size == null || size.isBlank()) ? DEFAULT_SIZE : size.trim();
        this.requestTimeout = Duration.ofSeconds(timeoutSec > 0 ? timeoutSec : 75L);
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(15))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    public String getDefaultEndpoint() {
        return defaultEndpoint;
    }

    public String getDefaultModel() {
        return defaultModel;
    }

    /**
     * 解析可用 API Key（不返回明文给前端，不写日志）。
     */
    public String resolveApiKey(String requestOverrideKey) {
        if (requestOverrideKey != null && !requestOverrideKey.isBlank()) {
            return requestOverrideKey.trim();
        }
        if (!configuredApiKey.isEmpty()) {
            return configuredApiKey;
        }
        String envKey = System.getenv("ARK_API_KEY");
        if (envKey != null && !envKey.isBlank()) {
            return envKey.trim();
        }
        String envKey2 = System.getenv("SEEDREAM_API_KEY");
        if (envKey2 != null && !envKey2.isBlank()) {
            return envKey2.trim();
        }
        return readDotEnvLocalKey();
    }

    public boolean hasServerApiKey() {
        return !resolveApiKey(null).isEmpty();
    }

    /**
     * 调用豆包 Seedream 5.0 多图编辑接口生成全身试穿图，返回原始图像字节。
     */
    public byte[] generateTryonImage(
            String apiKey,
            String endpointOverride,
            String modelOverride,
            List<String> referenceDataUris,
            String prompt) throws IOException, InterruptedException {
        String key = resolveApiKey(apiKey);
        if (key.isEmpty()) {
            throw new IllegalStateException("未配置豆包 Seedream API Key，请在工作台输入框填写或配置本地 ARK_API_KEY");
        }
        String url = (endpointOverride != null && !endpointOverride.isBlank())
                ? endpointOverride.trim()
                : defaultEndpoint;
        String model = (modelOverride != null && !modelOverride.isBlank())
                ? modelOverride.trim()
                : defaultModel;

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("prompt", prompt);
        if (referenceDataUris != null && !referenceDataUris.isEmpty()) {
            body.put("image", referenceDataUris);
        }
        body.put("size", imageSize);
        body.put("response_format", "b64_json");
        body.put("watermark", false);

        String jsonPayload = objectMapper.writeValueAsString(body);
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(requestTimeout)
                .header("Authorization", "Bearer " + key)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(jsonPayload, StandardCharsets.UTF_8))
                .build();

        long startMs = System.currentTimeMillis();
        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        long elapsedMs = System.currentTimeMillis() - startMs;

        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            String errMsg = extractErrorMessage(resp.body());
            log.warn("Seedream 生图请求失败: HTTP {} ({}ms) - {}", resp.statusCode(), elapsedMs, errMsg);
            throw new IOException("豆包生图失败 (HTTP " + resp.statusCode() + "): " + errMsg);
        }

        JsonNode root = objectMapper.readTree(resp.body());
        JsonNode dataNode = root.path("data");
        if (!dataNode.isArray() || dataNode.isEmpty()) {
            throw new IOException("豆包生图返回为空 data 数组");
        }
        JsonNode first = dataNode.get(0);
        String b64 = first.path("b64_json").asText("");
        if (!b64.isEmpty()) {
            log.info("Seedream 生图成功 (b64_json, {}ms)", elapsedMs);
            return Base64.getDecoder().decode(b64);
        }
        String imageUrl = first.path("url").asText("");
        if (!imageUrl.isEmpty()) {
            HttpRequest dlReq = HttpRequest.newBuilder()
                    .uri(URI.create(imageUrl))
                    .timeout(Duration.ofSeconds(30))
                    .GET()
                    .build();
            HttpResponse<byte[]> dlResp = httpClient.send(dlReq, HttpResponse.BodyHandlers.ofByteArray());
            if (dlResp.statusCode() >= 200 && dlResp.statusCode() < 300 && dlResp.body() != null && dlResp.body().length > 0) {
                log.info("Seedream 生图成功 (url, {}ms)", elapsedMs);
                return dlResp.body();
            }
            throw new IOException("下载豆包生成图片失败 (HTTP " + dlResp.statusCode() + ")");
        }
        throw new IOException("豆包生图响应缺少 b64_json 与 url 字段");
    }

    private String extractErrorMessage(String body) {
        if (body == null || body.isBlank()) {
            return "空响应";
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            String msg = root.path("error").path("message").asText("");
            if (!msg.isEmpty()) {
                return msg;
            }
            String msg2 = root.path("message").asText("");
            if (!msg2.isEmpty()) {
                return msg2;
            }
        } catch (Exception ignored) {
            // fall through
        }
        return body.length() > 180 ? body.substring(0, 180) : body;
    }

    private String readDotEnvLocalKey() {
        for (String name : List.of(".env.local", ".env")) {
            Path p = Path.of(name).toAbsolutePath().normalize();
            if (!Files.isRegularFile(p)) {
                continue;
            }
            try {
                for (String rawLine : Files.readAllLines(p, StandardCharsets.UTF_8)) {
                    String line = rawLine.trim();
                    if (line.isEmpty() || line.startsWith("#")) {
                        continue;
                    }
                    int eq = line.indexOf('=');
                    if (eq <= 0) {
                        continue;
                    }
                    String k = line.substring(0, eq).trim();
                    if ("ARK_API_KEY".equals(k) || "SEEDREAM_API_KEY".equals(k)) {
                        String v = line.substring(eq + 1).trim();
                        if ((v.startsWith("\"") && v.endsWith("\"")) || (v.startsWith("'") && v.endsWith("'"))) {
                            v = v.substring(1, v.length() - 1).trim();
                        }
                        if (!v.isEmpty()) {
                            return v;
                        }
                    }
                }
            } catch (IOException ignored) {
                // ignore unreadable env file
            }
        }
        return "";
    }
}
