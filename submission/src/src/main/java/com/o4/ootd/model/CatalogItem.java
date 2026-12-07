// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.model;

import java.util.List;

/**
 * 对应官方 03_样例数据/catalog.csv 的虚构时尚单品模型。
 */
public record CatalogItem(
        String itemId,
        String nameZh,
        String nameEn,
        String category,
        double priceUsd,
        double origPriceUsd,
        String color,
        String imagePlaceholder,
        List<String> tags,
        double rating,
        String slot,
        String colorHex
) {
}
