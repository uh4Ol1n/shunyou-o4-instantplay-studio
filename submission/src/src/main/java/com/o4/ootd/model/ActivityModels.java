// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.model;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;
import java.util.Map;

/**
 * 严格对齐官方 config_schema.md 与《前后端接口文档》的活动配置模型。
 * 字段命名采用标准下划线格式，直接序列化即可同时兼容评测输出与前端接口。
 */
public final class ActivityModels {

    private ActivityModels() {
    }

    public record TimeWindow(
            String start,
            String end,
            String timezone
    ) {
    }

    public record Limits(
            int per_user_draws,
            Integer per_user_wins,
            String reset_period
    ) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Reward(
            String type,
            double value,
            String currency,
            Double min_spend
    ) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record TierConfig(
            String prize_id,
            double probability,
            int stock_total,
            Reward reward,
            Map<String, Map<String, String>> i18n,
            Map<String, Object> display
    ) {
    }

    public record AssumptionItem(
            String path,
            String value,
            String reason
    ) {
    }

    public record H5Theme(
            String primaryColor,
            String secondaryColor,
            String bgStyle
    ) {
    }

    public record OutfitSet(
            String outfitId,
            String outfitName,
            List<String> styleTags,
            CatalogItem topItem,
            CatalogItem bottomItem,
            double origTotalUsd,
            double promoTotalUsd
    ) {
    }

    public record H5Config(
            String templateType,
            String challengeTitle,
            String challengeHint,
            H5Theme theme,
            int pickCount,
            List<CatalogItem> featuredItems,
            List<OutfitSet> outfitSets
    ) {
    }

    public record ActivityConfig(
            String schema_version,
            String activity_id,
            String source_prompt,
            String gameplay,
            String region,
            List<String> locales,
            String default_locale,
            TimeWindow time_window,
            Limits limits,
            List<TierConfig> tiers,
            Map<String, Object> gameplay_rules,
            List<AssumptionItem> assumptions,
            String ruleSummary,
            H5Config h5_config
    ) {
    }

    public record ActivityVersion(
            int version,
            String createdAt,
            String summary,
            ActivityConfig config
    ) {
    }
}
