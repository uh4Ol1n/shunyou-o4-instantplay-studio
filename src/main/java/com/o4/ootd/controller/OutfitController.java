// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.controller;

import com.o4.ootd.service.OutfitAnalysisService;
import com.o4.ootd.service.OutfitAnalysisService.AnalyzeRequest;
import com.o4.ootd.service.OutfitAnalysisService.AnalyzeResponse;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 穿搭分析接口控制器：提供离线确定性规则引擎分析端点（扁平 JSON）。
 */
@RestController
@RequestMapping("/api/outfit")
public class OutfitController {

    private final OutfitAnalysisService outfitAnalysisService;

    public OutfitController(OutfitAnalysisService outfitAnalysisService) {
        this.outfitAnalysisService = outfitAnalysisService;
    }

    @PostMapping(value = "/analyze", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<AnalyzeResponse> analyze(
            @RequestBody(required = false) AnalyzeRequest request) {
        return ResponseEntity.ok(outfitAnalysisService.analyze(request));
    }
}
