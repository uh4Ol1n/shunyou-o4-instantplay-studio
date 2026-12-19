// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.model;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 决赛轨道 2 试衣微引擎数据契约模型（兼容 Spring Boot 4.2 + Jackson 3）。
 */
public final class TryonModels {

    private TryonModels() {
    }

    public enum TryonTaskStatus {
        GENERATING_BASE,
        BASE_READY,
        COMPLETED,
        FAILED,
        CANCELLED
    }

    public record TryonErrorResponse(
            String code,
            String message
    ) {
    }

    public record TryonHealthResponse(
            boolean available,
            String status,
            String provider,
            String gpu,
            List<String> readyGenders,
            String message
    ) {
        public TryonHealthResponse {
            readyGenders = copyNonNullList(readyGenders);
        }
    }

    public record WorkerHealthPayload(
            String status,
            String provider,
            String gpu,
            List<String> readyGenders
    ) {
        public WorkerHealthPayload {
            readyGenders = copyNonNullList(readyGenders);
        }
    }

    public record WorkerGenerateResult(
            byte[] webpBytes,
            String provider,
            long elapsedMs
    ) {
    }

    public record ValidatedImage(
            byte[] bytes,
            String extension,
            String contentType
    ) {
    }

    public record ValidatedPrice(
            double origPriceUsd,
            double priceUsd
    ) {
    }

    public record TryonItemUploadResponse(
            String itemId,
            String taskId,
            TryonTaskStatus status,
            String gender,
            String slot,
            String name,
            String colorHex,
            double origPriceUsd,
            double priceUsd,
            String thumbUrl
    ) {
    }

    public record TryonTaskView(
            String taskId,
            String itemId,
            String gender,
            String slot,
            TryonTaskStatus status,
            int progressDone,
            int progressTotal,
            String previewUrl,
            String error
    ) {
    }

    public record TryonWardrobeItem(
            String itemId,
            String nameZh,
            String nameEn,
            String category,
            String slot,
            String gender,
            String color,
            String colorHex,
            double origPriceUsd,
            double priceUsd,
            String thumbUrl,
            boolean custom,
            TryonTaskStatus status
    ) {
    }

    public record TryonCustomItemView(
            String itemId,
            String name,
            String gender,
            String slot,
            String colorHex,
            double origPriceUsd,
            double priceUsd,
            String thumbUrl,
            String taskId,
            TryonTaskStatus status,
            int progressDone,
            int progressTotal,
            String previewUrl,
            String error
    ) {
    }

    /**
     * 隐藏羁绊套装的分析结果覆盖项（styleTag + 至少一条限定夸赞）。
     */
    public record AnalysisOverride(
            String styleTag,
            List<String> highlights
    ) {
        public AnalysisOverride {
            highlights = copyNonNullList(highlights);
        }
    }

    /**
     * 隐藏羁绊套装规则：内置指定上下装组合命中后触发限定造型与分析文案覆盖。
     */
    public record HiddenSetRule(
            String setId,
            String gender,
            String requiredTopId,
            String requiredBottomId,
            List<String> requiredTraits,
            String transformImageUrl,
            String setTitle,
            String hairDesc,
            String shoesDesc,
            String poseDesc,
            AnalysisOverride analysisOverride,
            String plazaBadgeText,
            boolean placeholder
    ) {
        public HiddenSetRule {
            requiredTraits = copyNonNullList(requiredTraits);
        }
    }

    public record TryonWardrobeResponse(
            String gender,
            int maxCustomItems,
            int customCount,
            List<TryonWardrobeItem> tops,
            List<TryonWardrobeItem> bottoms,
            List<TryonCustomItemView> customItems,
            Map<String, String> matrixMap,
            List<HiddenSetRule> hiddenSets
    ) {
        public TryonWardrobeResponse {
            tops = copyNonNullList(tops);
            bottoms = copyNonNullList(bottoms);
            customItems = copyNonNullList(customItems);
            matrixMap = copyNonNullMap(matrixMap);
            hiddenSets = copyNonNullList(hiddenSets);
        }

        /**
         * 兼容旧调用方的 7 参构造器，hiddenSets 默认为空列表。
         */
        public TryonWardrobeResponse(
                String gender,
                int maxCustomItems,
                int customCount,
                List<TryonWardrobeItem> tops,
                List<TryonWardrobeItem> bottoms,
                List<TryonCustomItemView> customItems,
                Map<String, String> matrixMap
        ) {
            this(gender, maxCustomItems, customCount, tops, bottoms, customItems, matrixMap, List.of());
        }
    }

    public record TryonDeleteResponse(
            String itemId,
            String gender,
            boolean deleted,
            int removedFiles,
            String cancelledTaskId
    ) {
    }

    public record CustomItemMeta(
            String itemId,
            String gender,
            String slot,
            String name,
            String colorHex,
            double origPriceUsd,
            double priceUsd,
            String thumbFilename,
            String createdAt,
            String lastTaskStatus
    ) {
    }

    public record WardrobeMetaStore(
            int nextSequence,
            List<CustomItemMeta> items
    ) {
        public WardrobeMetaStore {
            if (nextSequence < 101) {
                nextSequence = 101;
            }
            items = copyNonNullList(items);
        }
    }

    private static <T> List<T> copyNonNullList(List<T> source) {
        if (source == null || source.isEmpty()) {
            return List.of();
        }
        return source.stream().filter(Objects::nonNull).toList();
    }

    private static <K, V> Map<K, V> copyNonNullMap(Map<K, V> source) {
        if (source == null || source.isEmpty()) {
            return Map.of();
        }
        Map<K, V> filtered = new LinkedHashMap<>();
        for (Map.Entry<K, V> entry : source.entrySet()) {
            if (entry != null && entry.getKey() != null && entry.getValue() != null) {
                filtered.put(entry.getKey(), entry.getValue());
            }
        }
        return Map.copyOf(filtered);
    }
}
