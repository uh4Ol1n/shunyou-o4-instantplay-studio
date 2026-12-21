// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.controller;

import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.model.ActivityModels.OutfitSet;
import com.o4.ootd.model.AiModels.AiGenerateResponse;
import com.o4.ootd.model.AiModels.AiLogEntry;
import com.o4.ootd.model.AiModels.AiModifyResponse;
import com.o4.ootd.model.AiModels.EvalBatchSummary;
import com.o4.ootd.model.ApiResponse;
import com.o4.ootd.model.CatalogItem;
import com.o4.ootd.model.SiteInfo;
import com.o4.ootd.service.ActivityManagerService;
import com.o4.ootd.service.AiConfigEngineService;
import com.o4.ootd.service.AiConfigEngineService.GenerationOutcome;
import com.o4.ootd.service.AiConfigEngineService.ModifyOutcome;
import com.o4.ootd.service.DataCatalogService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Optional;

/**
 * 运营工作台与消费者 H5 页面使用的扩展接口（统一使用 ApiResponse 包装）。
 */
@RestController
@RequestMapping("/api")
public class ActivityController {

    private final ActivityManagerService activityManager;
    private final DataCatalogService catalogService;
    private final AiConfigEngineService aiConfigEngineService;

    public ActivityController(
            ActivityManagerService activityManager,
            DataCatalogService catalogService,
            AiConfigEngineService aiConfigEngineService) {
        this.activityManager = activityManager;
        this.catalogService = catalogService;
        this.aiConfigEngineService = aiConfigEngineService;
    }

    @GetMapping("/activities")
    public ApiResponse<List<Map<String, Object>>> listActivities() {
        return ApiResponse.ok(activityManager.listSummaries());
    }

    @GetMapping("/activities/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getActivity(@PathVariable("id") String id) {
        Optional<ActivityRuntime> opt = activityManager.findRuntime(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(ApiResponse.fail(40003, "活动不存在: " + id));
        }
        return ResponseEntity.ok(ApiResponse.ok(opt.get().detailView()));
    }

    @GetMapping("/activities/{id}/versions")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> getVersions(@PathVariable("id") String id) {
        if (activityManager.findRuntime(id).isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(ApiResponse.fail(40003, "活动不存在: " + id));
        }
        return ResponseEntity.ok(ApiResponse.ok(activityManager.getVersionSummaries(id)));
    }

    @PostMapping("/activities/{id}/rollback")
    public ResponseEntity<ApiResponse<Map<String, Object>>> rollback(
            @PathVariable("id") String id,
            @RequestBody(required = false) Map<String, Object> body) {
        Object tv = body == null ? null : body.get("targetVersion");
        if (tv instanceof Boolean || !(tv instanceof Number num)
                || num.doubleValue() != Math.rint(num.doubleValue())
                || num.doubleValue() < 1
                || num.doubleValue() > Integer.MAX_VALUE) {
            return ResponseEntity.badRequest().body(ApiResponse.fail(40001, "缺少合法的整数参数 targetVersion"));
        }
        Optional<ActivityRuntime> opt = activityManager.rollback(id, num.intValue());
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(ApiResponse.fail(40003, "活动或目标版本不存在"));
        }
        return ResponseEntity.ok(ApiResponse.ok(opt.get().detailView()));
    }

    @PostMapping("/ai/generate")
    public ResponseEntity<ApiResponse<AiGenerateResponse>> generateConfig(
            @RequestBody(required = false) Map<String, Object> body) {
        String prompt = strParam(body, "prompt");
        if (prompt == null || prompt.isBlank()) {
            return ResponseEntity.badRequest()
                    .body(ApiResponse.fail(40001, "prompt 不能为空"));
        }
        String taskId = strParam(body, "taskId");
        String apiKey = strParam(body, "apiKey");
        String baseUrl = strParam(body, "baseUrl");
        String model = strParam(body, "model");

        GenerationOutcome outcome = aiConfigEngineService.generate(prompt, taskId, apiKey, baseUrl, model);
        if (outcome.draft() != null) {
            activityManager.saveDraft(outcome.draft());
        }
        return ResponseEntity.ok(ApiResponse.ok(outcome.response()));
    }

    @PostMapping("/ai/modify")
    public ResponseEntity<ApiResponse<AiModifyResponse>> modifyConfig(
            @RequestBody(required = false) Map<String, Object> body) {
        String baseActivityId = strParam(body, "baseActivityId");
        String prompt = strParam(body, "prompt");
        if (baseActivityId == null || baseActivityId.isBlank() || prompt == null || prompt.isBlank()) {
            return ResponseEntity.badRequest()
                    .body(ApiResponse.fail(40001, "baseActivityId 和 prompt 不能为空"));
        }
        Optional<ActivityRuntime> baseOpt = activityManager.findRuntime(baseActivityId.trim());
        if (baseOpt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(ApiResponse.fail(40003, "基础活动不存在: " + baseActivityId));
        }

        boolean inProgress = body != null && Boolean.TRUE.equals(body.get("inProgress"));
        String taskId = strParam(body, "taskId");
        String apiKey = strParam(body, "apiKey");
        String baseUrl = strParam(body, "baseUrl");
        String model = strParam(body, "model");

        ModifyOutcome outcome = aiConfigEngineService.modify(
                baseOpt.get().getConfig(), prompt, inProgress, taskId, apiKey, baseUrl, model);
        if (outcome.draft() != null) {
            activityManager.saveDraft(outcome.draft());
        }
        return ResponseEntity.ok(ApiResponse.ok(outcome.response()));
    }

    @PostMapping("/activities/confirm")
    public ResponseEntity<ApiResponse<Map<String, Object>>> confirmActivity(
            @RequestBody(required = false) Map<String, Object> body) {
        String draftId = strParam(body, "draftId");
        boolean activateNow = body == null || !(body.get("activateNow") instanceof Boolean b) || b;
        try {
            Map<String, Object> detail = activityManager.confirmDraft(draftId, activateNow);
            return ResponseEntity.ok(ApiResponse.ok(detail));
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(ApiResponse.fail(40003, e.getMessage()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest()
                    .body(ApiResponse.fail(40001, e.getMessage()));
        }
    }

    @GetMapping("/logs/ai")
    public ApiResponse<List<AiLogEntry>> getAiLogs(
            @RequestParam(value = "limit", defaultValue = "50") int limit) {
        return ApiResponse.ok(aiConfigEngineService.getRecentLogs(limit));
    }

    @PostMapping("/eval/run-batch")
    public ResponseEntity<ApiResponse<EvalBatchSummary>> runEvalBatch(
            @RequestBody(required = false) Map<String, Object> body) {
        String outDir = strParam(body, "outDir");
        String inputsPath = strParam(body, "inputsPath");
        String apiKey = strParam(body, "apiKey");
        String baseUrl = strParam(body, "baseUrl");
        String model = strParam(body, "model");
        try {
            EvalBatchSummary summary = aiConfigEngineService.runBatch(inputsPath, outDir, apiKey, baseUrl, model);
            return ResponseEntity.ok(ApiResponse.ok(summary));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest()
                    .body(ApiResponse.fail(40001, e.getMessage()));
        }
    }

    private static String strParam(Map<String, Object> body, String key) {
        if (body == null) {
            return null;
        }
        Object val = body.get(key);
        return val instanceof String s ? s : null;
    }

    @GetMapping("/activities/{id}/export-min")
    public ResponseEntity<Map<String, Object>> exportMin(@PathVariable("id") String id) {
        Optional<ActivityRuntime> opt = activityManager.findRuntime(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "activity_not_found"));
        }
        return ResponseEntity.ok(activityManager.exportMinConfig(opt.get().getConfig()));
    }

    @GetMapping("/catalog")
    public ApiResponse<List<CatalogItem>> listCatalog(
            @RequestParam(value = "tag", required = false) String tag,
            @RequestParam(value = "slot", required = false) String slot,
            @RequestParam(value = "limit", defaultValue = "12") int limit) {
        return ApiResponse.ok(catalogService.listCatalog(tag, slot, limit));
    }

    /**
     * H13 路径A：独立补充目录（男装16新款）。加性端点，/api/catalog 保持 base-only。
     */
    @GetMapping("/catalog/extra")
    public ApiResponse<List<CatalogItem>> listExtraCatalog() {
        return ApiResponse.ok(catalogService.listExtraCatalog());
    }

    @GetMapping("/outfits")
    public ResponseEntity<ApiResponse<List<OutfitSet>>> listOutfits(
            @RequestParam(value = "activityId", required = false) String activityId,
            @RequestParam(value = "tag", required = false) String tag) {
        ActivityRuntime runtime;
        if (activityId == null || activityId.isBlank() || "active".equalsIgnoreCase(activityId.trim())) {
            runtime = activityManager.getActiveRuntime();
        } else {
            Optional<ActivityRuntime> opt = activityManager.findRuntime(activityId.trim());
            if (opt.isEmpty()) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(ApiResponse.fail(40003, "活动不存在: " + activityId));
            }
            runtime = opt.get();
        }
        List<OutfitSet> source = null;
        if (runtime != null && runtime.getConfig() != null && runtime.getConfig().h5_config() != null) {
            source = runtime.getConfig().h5_config().outfitSets();
        }
        if (source == null || source.isEmpty()) {
            source = catalogService.curateOutfitSets(7);
        }
        return ResponseEntity.ok(ApiResponse.ok(catalogService.filterOutfits(source, tag)));
    }

    @GetMapping("/sites")
    public ApiResponse<List<SiteInfo>> listSites() {
        return ApiResponse.ok(catalogService.listSites());
    }
}
