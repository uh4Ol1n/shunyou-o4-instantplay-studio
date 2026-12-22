// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.controller;

import com.o4.ootd.model.TryonModels.TryonDeleteResponse;
import com.o4.ootd.model.TryonModels.TryonHealthResponse;
import com.o4.ootd.model.TryonModels.TryonItemUploadResponse;
import com.o4.ootd.model.TryonModels.TryonTaskView;
import com.o4.ootd.model.TryonModels.TryonWardrobeResponse;
import com.o4.ootd.service.SeedreamTryonClient;
import com.o4.ootd.service.TryonWardrobeService;
import com.o4.ootd.service.TryonWorkerClient;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 试衣微引擎接口控制器（提供健康探活、新品上传、任务进度查询、动态衣橱与删除清理端点，统一返回扁平 JSON）。
 */
@RestController
@RequestMapping("/api/tryon")
public class TryonController {

    private static final Map<String, String> HIDDEN_AUDIO_BASE_NAMES = Map.of(
            "HS_MALE_STAGE", "hidden_stage",
            "HS_MALE_SUIT", "hidden_suit",
            "HS_MALE_CAMPUS", "hidden_campus",
            "HS_FEMALE_COS", "hidden_cos",
            "HS_FEMALE_HERON", "hidden_heron",
            "HS_FEMALE_LETTER", "hidden_letter"
    );
    private static final List<String> HIDDEN_AUDIO_EXTENSIONS = List.of("mp3", "wav", "ogg", "m4a");

    private final TryonWorkerClient tryonWorkerClient;
    private final TryonWardrobeService tryonWardrobeService;
    private final Path storageRoot;

    @Autowired(required = false)
    private SeedreamTryonClient seedreamTryonClient;

    @Autowired
    public TryonController(
            TryonWorkerClient tryonWorkerClient,
            TryonWardrobeService tryonWardrobeService,
            @Value("${tryon.storage.root:runtime-data/tryon}") String storageRootConfig) {
        this.tryonWorkerClient = tryonWorkerClient;
        this.tryonWardrobeService = tryonWardrobeService;
        String rootText = (storageRootConfig == null || storageRootConfig.isBlank())
                ? "runtime-data/tryon"
                : storageRootConfig.trim();
        this.storageRoot = Path.of(rootText).toAbsolutePath().normalize();
    }

    public TryonController(TryonWorkerClient tryonWorkerClient, TryonWardrobeService tryonWardrobeService) {
        this(tryonWorkerClient, tryonWardrobeService, "runtime-data/tryon");
    }

    @GetMapping("/health")
    public ResponseEntity<TryonHealthResponse> health() {
        return ResponseEntity.ok(tryonWorkerClient.checkHealth());
    }

    @GetMapping("/seedream-status")
    public ResponseEntity<Map<String, Object>> seedreamStatus() {
        Map<String, Object> result = new LinkedHashMap<>();
        boolean configured = seedreamTryonClient != null && seedreamTryonClient.hasServerApiKey();
        result.put("configured", configured);
        result.put("endpoint", seedreamTryonClient != null ? seedreamTryonClient.getDefaultEndpoint() : SeedreamTryonClient.DEFAULT_ENDPOINT);
        result.put("model", seedreamTryonClient != null ? seedreamTryonClient.getDefaultModel() : SeedreamTryonClient.DEFAULT_MODEL);
        result.put("cutoutScriptReady", Files.isRegularFile(Path.of("scripts/cutout_tool.py").toAbsolutePath().normalize()));
        return ResponseEntity.ok(result);
    }

    @PostMapping(value = "/quick-matrix", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> uploadQuickMatrix(
            @RequestPart("file") MultipartFile file,
            @RequestParam("name") String name,
            @RequestParam("gender") String gender,
            @RequestParam("slot") String slot,
            @RequestParam(value = "partnerIds", required = false) String partnerIds,
            @RequestParam(value = "matchMode", required = false) String matchMode,
            @RequestParam(value = "colorHex", required = false) String colorHex,
            @RequestParam(value = "origPriceUsd", required = false) String origPriceUsd,
            @RequestParam(value = "priceUsd", required = false) String priceUsd,
            @RequestHeader(value = "X-Seedream-Api-Key", required = false) String apiKeyHeader,
            @RequestHeader(value = "X-Seedream-Endpoint", required = false) String endpointHeader,
            @RequestHeader(value = "X-Seedream-Model", required = false) String modelHeader) {
        return ResponseEntity.ok(
                tryonWardrobeService.uploadQuickMatrix(
                        file, name, gender, slot, partnerIds, matchMode, colorHex, origPriceUsd, priceUsd,
                        apiKeyHeader, endpointHeader, modelHeader
                )
        );
    }

    @GetMapping("/hidden-audio-url")
    public ResponseEntity<Map<String, Object>> getHiddenAudioUrl(
            @RequestParam(value = "setId", required = false) String setId) {
        Map<String, Object> result = new LinkedHashMap<>();
        String baseName = setId == null ? null : HIDDEN_AUDIO_BASE_NAMES.get(setId.trim());
        if (baseName != null) {
            for (String ext : HIDDEN_AUDIO_EXTENSIONS) {
                String filename = baseName + "." + ext;
                Path runtimeFile = storageRoot.resolve("audio").resolve(filename).normalize();
                if (runtimeFile.startsWith(storageRoot) && Files.isRegularFile(runtimeFile)) {
                    try {
                        if (Files.size(runtimeFile) > 0L) {
                            long mtime = Files.getLastModifiedTime(runtimeFile).toMillis();
                            result.put("available", true);
                            result.put("url", "/runtime-assets/tryon/audio/" + filename + "?v=" + mtime);
                            return ResponseEntity.ok(result);
                        }
                    } catch (Exception ignored) {
                        // Fall through to classpath check and silent synth fallback
                    }
                }
                ClassPathResource classpathFile = new ClassPathResource("static/assets/audio/" + filename);
                if (classpathFile.exists()) {
                    result.put("available", true);
                    result.put("url", "assets/audio/" + filename);
                    return ResponseEntity.ok(result);
                }
            }
        }
        result.put("available", false);
        result.put("url", null);
        return ResponseEntity.ok(result);
    }

    @PostMapping(value = "/items", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<TryonItemUploadResponse> uploadItem(
            @RequestPart("file") MultipartFile file,
            @RequestParam("name") String name,
            @RequestParam("gender") String gender,
            @RequestParam("slot") String slot,
            @RequestParam(value = "colorHex", required = false) String colorHex,
            @RequestParam(value = "origPriceUsd", required = false) String origPriceUsd,
            @RequestParam(value = "priceUsd", required = false) String priceUsd) {
        return ResponseEntity.ok(
                tryonWardrobeService.uploadItem(file, name, gender, slot, colorHex, origPriceUsd, priceUsd)
        );
    }

    @GetMapping("/tasks/{taskId}")
    public ResponseEntity<TryonTaskView> getTask(@PathVariable("taskId") String taskId) {
        return ResponseEntity.ok(tryonWardrobeService.getTask(taskId));
    }

    @GetMapping("/wardrobe")
    public ResponseEntity<TryonWardrobeResponse> getWardrobe(
            @RequestParam(value = "gender", required = false) String gender) {
        return ResponseEntity.ok(tryonWardrobeService.getWardrobe(gender == null ? "female" : gender));
    }

    @DeleteMapping("/items/{itemId}")
    public ResponseEntity<TryonDeleteResponse> deleteItem(@PathVariable("itemId") String itemId) {
        return ResponseEntity.ok(tryonWardrobeService.deleteItem(itemId));
    }
}
