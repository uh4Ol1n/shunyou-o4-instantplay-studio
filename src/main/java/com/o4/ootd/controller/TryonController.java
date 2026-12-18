// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.controller;

import com.o4.ootd.model.TryonModels.TryonDeleteResponse;
import com.o4.ootd.model.TryonModels.TryonHealthResponse;
import com.o4.ootd.model.TryonModels.TryonItemUploadResponse;
import com.o4.ootd.model.TryonModels.TryonTaskView;
import com.o4.ootd.model.TryonModels.TryonWardrobeResponse;
import com.o4.ootd.service.TryonWardrobeService;
import com.o4.ootd.service.TryonWorkerClient;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * 试衣微引擎接口控制器（提供健康探活、新品上传、任务进度查询、动态衣橱与删除清理端点，统一返回扁平 JSON）。
 */
@RestController
@RequestMapping("/api/tryon")
public class TryonController {

    private final TryonWorkerClient tryonWorkerClient;
    private final TryonWardrobeService tryonWardrobeService;

    public TryonController(TryonWorkerClient tryonWorkerClient, TryonWardrobeService tryonWardrobeService) {
        this.tryonWorkerClient = tryonWorkerClient;
        this.tryonWardrobeService = tryonWardrobeService;
    }

    @GetMapping("/health")
    public ResponseEntity<TryonHealthResponse> health() {
        return ResponseEntity.ok(tryonWorkerClient.checkHealth());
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
