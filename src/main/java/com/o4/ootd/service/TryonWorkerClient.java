// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.config.TryonExceptionHandler.TryonWorkerException;
import com.o4.ootd.model.TryonModels.TryonHealthResponse;
import com.o4.ootd.model.TryonModels.ValidatedImage;
import com.o4.ootd.model.TryonModels.WorkerGenerateResult;
import com.o4.ootd.model.TryonModels.WorkerHealthPayload;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Tryon Worker HTTP 客户端（显式 HTTP/1.1，严格区分 /v1/health 3s 与 /v1/tryon/generate 120s 超时）。
 */
@Service
public class TryonWorkerClient {

    private final String baseUrl;
    private final long healthTimeoutMs;
    private final long generateTimeoutMs;
    private final long autocropTimeoutMs;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    @Autowired
    public TryonWorkerClient(
            @Value("${tryon.worker.base-url:http://127.0.0.1:8091}") String baseUrl,
            @Value("${tryon.worker.health-timeout-ms:3000}") long healthTimeoutMs,
            @Value("${tryon.worker.generate-timeout-ms:120000}") long generateTimeoutMs,
            @Value("${tryon.worker.autocrop-timeout-ms:15000}") long autocropTimeoutMs,
            ObjectMapper objectMapper) {
        String normalizedBase = (baseUrl == null || baseUrl.isBlank())
                ? "http://127.0.0.1:8091"
                : baseUrl.trim();
        while (normalizedBase.endsWith("/")) {
            normalizedBase = normalizedBase.substring(0, normalizedBase.length() - 1);
        }
        this.baseUrl = normalizedBase;
        this.healthTimeoutMs = healthTimeoutMs > 0 ? healthTimeoutMs : 3000L;
        this.generateTimeoutMs = generateTimeoutMs > 0 ? generateTimeoutMs : 120000L;
        this.autocropTimeoutMs = autocropTimeoutMs > 0 ? autocropTimeoutMs : 15000L;
        this.objectMapper = objectMapper;
        long connectMs = Math.min(Math.max(this.healthTimeoutMs, 200L), 3000L);
        this.httpClient = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofMillis(connectMs))
                .build();
    }

    /**
     * 兼容既有测试与直接构造调用方的 4 参构造器（autocrop 超时取默认 15000ms）。
     */
    public TryonWorkerClient(
            String baseUrl,
            long healthTimeoutMs,
            long generateTimeoutMs,
            ObjectMapper objectMapper) {
        this(baseUrl, healthTimeoutMs, generateTimeoutMs, 15000L, objectMapper);
    }

    public TryonHealthResponse checkHealth() {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/v1/health"))
                .timeout(Duration.ofMillis(healthTimeoutMs))
                .GET()
                .build();
        CompletableFuture<HttpResponse<String>> future =
                httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        try {
            HttpResponse<String> response = future.get(healthTimeoutMs, TimeUnit.MILLISECONDS);
            if (response.statusCode() != 200) {
                return offlineHealth("HTTP " + response.statusCode());
            }
            WorkerHealthPayload payload = objectMapper.readValue(response.body(), WorkerHealthPayload.class);
            if (payload == null || !"ok".equalsIgnoreCase(payload.status())) {
                return offlineHealth("worker status=" + (payload == null ? "null" : payload.status()));
            }
            String provider = (payload.provider() == null || payload.provider().isBlank()) ? "unknown" : payload.provider();
            String gpu = (payload.gpu() == null || payload.gpu().isBlank()) ? "none" : payload.gpu();
            List<String> readyGenders = payload.readyGenders() == null
                    ? List.of()
                    : payload.readyGenders().stream().filter(Objects::nonNull).toList();
            return new TryonHealthResponse(true, "ok", provider, gpu, readyGenders, "试衣引擎在线");
        } catch (TimeoutException e) {
            future.cancel(true);
            return offlineHealth("探活超时 (" + healthTimeoutMs + "ms)");
        } catch (InterruptedException e) {
            future.cancel(true);
            Thread.currentThread().interrupt();
            return offlineHealth("探活被中断");
        } catch (ExecutionException e) {
            Throwable cause = e.getCause() != null ? e.getCause() : e;
            if (cause instanceof HttpTimeoutException) {
                return offlineHealth("探活超时 (" + healthTimeoutMs + "ms)");
            }
            return offlineHealth(safeDetail(cause));
        } catch (JacksonException e) {
            return offlineHealth(safeDetail(e));
        }
    }

    public WorkerGenerateResult generate(
            String gender,
            String slot,
            ValidatedImage garmentImage,
            byte[] baseImageWebp,
            boolean transparentBg) {
        if (garmentImage == null || garmentImage.bytes() == null || garmentImage.bytes().length == 0) {
            throw new IllegalArgumentException("garmentImage 不能为空");
        }

        String boundary = "----O4TryonBoundary" + UUID.randomUUID().toString().replace("-", "");
        byte[] bodyBytes = buildMultipartBody(boundary, gender, slot, garmentImage, baseImageWebp, transparentBg);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/v1/tryon/generate"))
                .timeout(Duration.ofMillis(generateTimeoutMs))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(bodyBytes))
                .build();

        CompletableFuture<HttpResponse<byte[]>> future =
                httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofByteArray());
        HttpResponse<byte[]> response;
        try {
            response = future.get(generateTimeoutMs, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            future.cancel(true);
            throw new TryonWorkerException(504, HttpStatus.GATEWAY_TIMEOUT, "WORKER_TIMEOUT",
                    "试衣生成请求超时 (" + generateTimeoutMs + "ms)");
        } catch (InterruptedException e) {
            future.cancel(true);
            Thread.currentThread().interrupt();
            throw new TryonWorkerException(503, HttpStatus.SERVICE_UNAVAILABLE, "WORKER_INTERRUPTED", "试衣生成请求被中断");
        } catch (ExecutionException e) {
            Throwable cause = e.getCause() != null ? e.getCause() : e;
            if (cause instanceof HttpTimeoutException) {
                throw new TryonWorkerException(504, HttpStatus.GATEWAY_TIMEOUT, "WORKER_TIMEOUT",
                        "试衣生成请求超时 (" + generateTimeoutMs + "ms)");
            }
            throw new TryonWorkerException(503, HttpStatus.SERVICE_UNAVAILABLE, "WORKER_UNAVAILABLE",
                    "无法连接试衣引擎: " + safeDetail(cause));
        }

        int statusCode = response.statusCode();
        if (statusCode == 200) {
            byte[] webpBytes = response.body();
            String contentType = response.headers().firstValue("Content-Type").orElse("").trim().toLowerCase(Locale.ROOT);
            if (!contentType.contains("image/webp")) {
                throw new TryonWorkerException(502, HttpStatus.BAD_GATEWAY, "INVALID_WORKER_RESPONSE",
                        contentType.isEmpty()
                                ? "试衣引擎响应缺失 Content-Type: image/webp"
                                : "试衣引擎响应 Content-Type 非 image/webp: " + contentType);
            }
            if (webpBytes == null || !TryonPathValidator.isValidWebpBytes(webpBytes)) {
                throw new TryonWorkerException(502, HttpStatus.BAD_GATEWAY, "INVALID_WORKER_RESPONSE",
                        "试衣引擎返回的 WebP 图像数据无效");
            }
            String provider = response.headers().firstValue("X-Tryon-Provider").orElse("unknown");
            long elapsedMs = parseLongHeader(response.headers().firstValue("X-Tryon-Elapsed-Ms").orElse("0"));
            return new WorkerGenerateResult(webpBytes, provider, elapsedMs);
        }

        throw parseWorkerError(statusCode, response.body());
    }

    /**
     * 调用 worker 服装图自动裁边居中接口，返回裁剪后的 WebP 字节。
     */
    public byte[] autocrop(ValidatedImage image, double paddingRatio, int targetSize) {
        if (image == null || image.bytes() == null || image.bytes().length == 0) {
            throw new IllegalArgumentException("image 不能为空");
        }

        String boundary = "----O4TryonBoundary" + UUID.randomUUID().toString().replace("-", "");
        byte[] bodyBytes = buildAutocropMultipartBody(boundary, image, paddingRatio, targetSize);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/v1/garment/autocrop"))
                .timeout(Duration.ofMillis(autocropTimeoutMs))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(bodyBytes))
                .build();

        CompletableFuture<HttpResponse<byte[]>> future =
                httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofByteArray());
        HttpResponse<byte[]> response;
        try {
            response = future.get(autocropTimeoutMs, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            future.cancel(true);
            throw new TryonWorkerException(504, HttpStatus.GATEWAY_TIMEOUT, "WORKER_TIMEOUT",
                    "裁图请求超时 (" + autocropTimeoutMs + "ms)");
        } catch (InterruptedException e) {
            future.cancel(true);
            Thread.currentThread().interrupt();
            throw new TryonWorkerException(503, HttpStatus.SERVICE_UNAVAILABLE, "WORKER_INTERRUPTED", "裁图请求被中断");
        } catch (ExecutionException e) {
            Throwable cause = e.getCause() != null ? e.getCause() : e;
            if (cause instanceof HttpTimeoutException) {
                throw new TryonWorkerException(504, HttpStatus.GATEWAY_TIMEOUT, "WORKER_TIMEOUT",
                        "裁图请求超时 (" + autocropTimeoutMs + "ms)");
            }
            throw new TryonWorkerException(503, HttpStatus.SERVICE_UNAVAILABLE, "WORKER_UNAVAILABLE",
                    "无法连接试衣引擎: " + safeDetail(cause));
        }

        int statusCode = response.statusCode();
        if (statusCode == 200) {
            byte[] webpBytes = response.body();
            String contentType = response.headers().firstValue("Content-Type").orElse("").trim().toLowerCase(Locale.ROOT);
            if (!contentType.contains("image/webp")) {
                throw new TryonWorkerException(502, HttpStatus.BAD_GATEWAY, "INVALID_WORKER_RESPONSE",
                        contentType.isEmpty()
                                ? "裁图引擎响应缺失 Content-Type: image/webp"
                                : "裁图引擎响应 Content-Type 非 image/webp: " + contentType);
            }
            if (webpBytes == null || !TryonPathValidator.isValidWebpBytes(webpBytes)) {
                throw new TryonWorkerException(502, HttpStatus.BAD_GATEWAY, "INVALID_WORKER_RESPONSE",
                        "裁图引擎返回的 WebP 图像数据无效");
            }
            return webpBytes;
        }

        throw parseWorkerError(statusCode, response.body());
    }

    private TryonWorkerException parseWorkerError(int statusCode, byte[] rawBody) {
        String text = rawBody == null ? "" : new String(rawBody, StandardCharsets.UTF_8);
        String code = "WORKER_HTTP_" + statusCode;
        String message = "试衣引擎返回错误 (" + statusCode + ")";
        if (!text.isBlank()) {
            try {
                JsonNode root = objectMapper.readTree(text);
                String parsedCode = root.path("code").asString("");
                String parsedMsg = root.path("message").asString("");
                if (!parsedCode.isBlank()) {
                    code = parsedCode;
                }
                if (!parsedMsg.isBlank()) {
                    message = parsedMsg;
                } else if (root.has("detail")) {
                    message = root.path("detail").toString();
                }
            } catch (JacksonException ignored) {
                message = text.length() > 200 ? text.substring(0, 200) : text;
            }
        }
        HttpStatus mappedStatus = switch (statusCode) {
            case 400, 422 -> HttpStatus.BAD_REQUEST;
            case 503 -> HttpStatus.SERVICE_UNAVAILABLE;
            default -> HttpStatus.BAD_GATEWAY;
        };
        return new TryonWorkerException(statusCode, mappedStatus, code, message);
    }

    private static byte[] buildMultipartBody(
            String boundary,
            String gender,
            String slot,
            ValidatedImage garmentImage,
            byte[] baseImageWebp,
            boolean transparentBg) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            writeTextPart(out, boundary, "gender", gender);
            writeTextPart(out, boundary, "slot", slot);
            writeTextPart(out, boundary, "transparent_bg", String.valueOf(transparentBg));
            writeFilePart(out, boundary, "garment_image", "garment" + garmentImage.extension(),
                    garmentImage.contentType(), garmentImage.bytes());
            if (baseImageWebp != null && baseImageWebp.length > 0) {
                writeFilePart(out, boundary, "base_image", "base.webp", "image/webp", baseImageWebp);
            }
            out.write(("--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("构造 multipart 请求体失败", e);
        }
    }

    private static byte[] buildAutocropMultipartBody(
            String boundary,
            ValidatedImage image,
            double paddingRatio,
            int targetSize) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            writeFilePart(out, boundary, "file", "crop" + image.extension(),
                    image.contentType(), image.bytes());
            writeTextPart(out, boundary, "padding_ratio", String.valueOf(paddingRatio));
            writeTextPart(out, boundary, "target_size", String.valueOf(targetSize));
            out.write(("--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("构造 autocrop multipart 请求体失败", e);
        }
    }

    private static void writeTextPart(ByteArrayOutputStream out, String boundary, String name, String value)
            throws IOException {
        String header = "--" + boundary + "\r\n"
                + "Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.UTF_8));
        out.write((value == null ? "" : value).getBytes(StandardCharsets.UTF_8));
        out.write("\r\n".getBytes(StandardCharsets.UTF_8));
    }

    private static void writeFilePart(
            ByteArrayOutputStream out,
            String boundary,
            String name,
            String filename,
            String contentType,
            byte[] data) throws IOException {
        String safeName = requireSafeHeaderValue(name, "part name").replace("\"", "_");
        String safeFilename = requireSafeHeaderValue(filename, "filename").replace("\"", "_");
        String safeContentType = requireSafeHeaderValue(contentType, "contentType");
        String header = "--" + boundary + "\r\n"
                + "Content-Disposition: form-data; name=\"" + safeName + "\"; filename=\"" + safeFilename + "\"\r\n"
                + "Content-Type: " + safeContentType + "\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.UTF_8));
        out.write(data);
        out.write("\r\n".getBytes(StandardCharsets.UTF_8));
    }

    private static String requireSafeHeaderValue(String value, String fieldName) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(fieldName + " 不能为空");
        }
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch == '\r' || ch == '\n' || ch == '\0') {
                throw new IllegalArgumentException(fieldName + " 包含非法换行或空字符");
            }
        }
        return value;
    }

    private static TryonHealthResponse offlineHealth(String reason) {
        return new TryonHealthResponse(
                false,
                "offline",
                "unknown",
                "none",
                List.of(),
                "试衣引擎离线或连接超时: " + (reason == null || reason.isBlank() ? "unknown" : reason)
        );
    }

    private static long parseLongHeader(String raw) {
        try {
            return Long.parseLong(raw.trim());
        } catch (NumberFormatException e) {
            return 0L;
        }
    }

    private static String safeDetail(Throwable t) {
        String msg = t.getMessage();
        return (msg == null || msg.isBlank()) ? t.getClass().getSimpleName() : msg;
    }
}
