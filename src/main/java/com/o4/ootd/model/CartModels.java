// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.model;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;
import java.util.Objects;

/**
 * 购物车模块数据契约模型（扁平 JSON，兼容 Spring Boot 4.2 + Jackson 3）。
 */
public final class CartModels {

    private CartModels() {
    }

    public record CartItem(
            String itemId,
            String nameZh,
            String gender,
            String slot,
            double priceUsd,
            double origPriceUsd,
            String colorHex,
            String thumbUrl,
            @JsonProperty("isEasterEgg") boolean isEasterEgg,
            String eggTag,
            boolean cropped,
            boolean custom,
            String source,
            String equipTopId,
            String equipBottomId,
            String cropMode,
            Long addedAt
    ) {
        /**
         * 兼容旧 16 参构造（addedAt 为可空加性字段）。
         */
        public CartItem(
                String itemId,
                String nameZh,
                String gender,
                String slot,
                double priceUsd,
                double origPriceUsd,
                String colorHex,
                String thumbUrl,
                boolean isEasterEgg,
                String eggTag,
                boolean cropped,
                boolean custom,
                String source,
                String equipTopId,
                String equipBottomId,
                String cropMode
        ) {
            this(itemId, nameZh, gender, slot, priceUsd, origPriceUsd, colorHex, thumbUrl,
                    isEasterEgg, eggTag, cropped, custom, source, equipTopId, equipBottomId, cropMode, null);
        }
    }

    public record CartItemsResponse(
            List<CartItem> items,
            int maxItems
    ) {
        public CartItemsResponse {
            items = items == null ? List.of() : items.stream().filter(Objects::nonNull).toList();
        }
    }

    public record CartImportMeta(
            String itemId,
            String nameZh,
            String gender,
            String slot,
            double priceUsd,
            double origPriceUsd,
            String colorHex,
            String thumbFilename,
            String cropMode,
            String createdAt
    ) {
    }

    public record MallCartMeta(
            String itemId,
            long addedAt
    ) {
    }

    public record CartMetaStore(
            int nextSequence,
            List<CartImportMeta> items,
            List<MallCartMeta> addedItems,
            List<String> removedIds
    ) {
        public CartMetaStore {
            if (nextSequence < 201) {
                nextSequence = 201;
            }
            items = items == null ? List.of() : items.stream().filter(Objects::nonNull).toList();
            addedItems = addedItems == null ? List.of() : addedItems.stream().filter(Objects::nonNull).toList();
            removedIds = removedIds == null ? List.of() : removedIds.stream().filter(Objects::nonNull).toList();
        }

        public CartMetaStore(int nextSequence, List<CartImportMeta> items) {
            this(nextSequence, items, List.of(), List.of());
        }
    }

    public record CartCheckoutItem(
            String itemId,
            Integer qty
    ) {
    }

    public record CartCheckoutRequest(
            String userId,
            List<CartCheckoutItem> items,
            String appliedCouponId
    ) {
    }

    public record CartCheckoutResponse(
            String orderNo,
            double origTotalUsd,
            double promoTotalUsd,
            double couponSavedUsd,
            double finalPayUsd,
            double savedPct,
            String couponNote,
            int itemCount
    ) {
    }
}
