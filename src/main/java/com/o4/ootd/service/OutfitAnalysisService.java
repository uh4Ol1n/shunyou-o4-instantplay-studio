// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.config.TryonExceptionHandler.TryonApiException;
import com.o4.ootd.model.CatalogItem;
import com.o4.ootd.model.CommunityApiException;
import com.o4.ootd.model.TryonModels.HiddenSetRule;
import com.o4.ootd.model.TryonModels.TryonCustomItemView;
import com.o4.ootd.model.TryonModels.TryonWardrobeItem;
import com.o4.ootd.model.TryonModels.TryonWardrobeResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * 穿搭分析服务：确定性离线规则引擎（无 LLM），基于商品目录/衣橱元数据与隐藏羁绊规则，
 * 输出稳定可复现的三维评分、风格标题、3 条中文夸赞与隐藏羁绊展示信息。
 */
@Service
public class OutfitAnalysisService {

    private static final List<String> SCENE_WORDS = List.of("通勤", "派对", "运动", "约会", "四季");

    private final DataCatalogService dataCatalogService;
    private final TryonWardrobeService tryonWardrobeService;
    private final HiddenSetService hiddenSetService;
    private final TryonPathValidator pathValidator;

    public OutfitAnalysisService(
            DataCatalogService dataCatalogService,
            TryonWardrobeService tryonWardrobeService,
            HiddenSetService hiddenSetService,
            TryonPathValidator pathValidator) {
        this.dataCatalogService = dataCatalogService;
        this.tryonWardrobeService = tryonWardrobeService;
        this.hiddenSetService = hiddenSetService;
        this.pathValidator = pathValidator;
    }

    public record AnalyzeRequest(
            String gender,
            String topId,
            String bottomId,
            String unlockedHiddenSetId
    ) {
    }

    public record HiddenSetView(
            String setId,
            String setTitle,
            String plazaBadgeText,
            String hairDesc,
            String shoesDesc,
            String poseDesc,
            String transformImageUrl
    ) {
    }

    public record AnalyzeResponse(
            String styleTitle,
            int colorScore,
            int slimmingScore,
            int sceneScore,
            List<String> highlights,
            double origTotalUsd,
            double promoTotalUsd,
            double savedUsd,
            String buyReason,
            HiddenSetView hiddenSet
    ) {
    }

    public AnalyzeResponse analyze(AnalyzeRequest request) {
        if (request == null) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "请求体不能为空");
        }
        String validGender = validateAnalyzeGender(request.gender());
        if (request.topId() == null || request.topId().isBlank()
                || request.bottomId() == null || request.bottomId().isBlank()) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "topId 与 bottomId 不能为空");
        }

        ResolvedItem top = resolveItem(request.topId());
        ResolvedItem bottom = resolveItem(request.bottomId());

        // 始终以服务端匹配结果为准，即使客户端传入 unlockedHiddenSetId 也不允许伪造触发
        Optional<HiddenSetRule> hiddenOpt = hiddenSetService.matchRule(validGender, top.itemId(), bottom.itemId());

        int colorScore = computeColorScore(top, bottom);
        int slimmingScore = computeSlimmingScore(top, bottom);
        int sceneScore = computeSceneScore(top, bottom);
        String styleTitle = computeStyleTitle(validGender, top, bottom, hiddenOpt);
        List<String> highlights = buildHighlights(top, bottom, hiddenOpt);

        BigDecimal origTotal = round2(top.origPriceUsd())
                .add(round2(bottom.origPriceUsd()))
                .setScale(2, RoundingMode.HALF_UP);
        BigDecimal promoTotal = round2(top.priceUsd())
                .add(round2(bottom.priceUsd()))
                .setScale(2, RoundingMode.HALF_UP);
        BigDecimal saved = origTotal.subtract(promoTotal).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);

        String buyReason = "「" + styleTitle + "」" + top.nameZh() + " 搭配 " + bottom.nameZh()
                + "，原价 $" + formatMoney(origTotal) + "，折后仅 $" + formatMoney(promoTotal)
                + "，立省 $" + formatMoney(saved) + "。";

        HiddenSetView hiddenSetView = hiddenOpt
                .map(rule -> new HiddenSetView(
                        rule.setId(),
                        rule.setTitle(),
                        rule.plazaBadgeText(),
                        rule.hairDesc(),
                        rule.shoesDesc(),
                        rule.poseDesc(),
                        rule.transformImageUrl()))
                .orElse(null);

        return new AnalyzeResponse(
                styleTitle,
                colorScore,
                slimmingScore,
                sceneScore,
                highlights,
                origTotal.doubleValue(),
                promoTotal.doubleValue(),
                saved.doubleValue(),
                buyReason,
                hiddenSetView
        );
    }

    private String validateAnalyzeGender(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "gender 必须为 female 或 male");
        }
        try {
            return pathValidator.validateGender(raw);
        } catch (TryonApiException ex) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "gender 必须为 female 或 male");
        }
    }

    private ResolvedItem resolveItem(String rawId) {
        if (rawId == null || rawId.isBlank()) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "商品 ID 不能为空");
        }
        String itemId = rawId.trim();

        Optional<CatalogItem> catalogOpt = dataCatalogService.findCatalogItem(itemId);
        if (catalogOpt.isPresent()) {
            CatalogItem item = catalogOpt.get();
            return new ResolvedItem(
                    item.itemId(),
                    item.nameZh(),
                    item.nameEn(),
                    normalizeSlot(item.slot()),
                    item.color(),
                    item.colorHex(),
                    item.origPriceUsd(),
                    item.priceUsd(),
                    safeTags(item.tags()),
                    false
            );
        }

        Optional<TryonWardrobeItem> builtinOpt = findWardrobeBuiltin(itemId);
        if (builtinOpt.isPresent()) {
            TryonWardrobeItem item = builtinOpt.get();
            return new ResolvedItem(
                    item.itemId(),
                    item.nameZh(),
                    item.nameEn(),
                    normalizeSlot(item.slot()),
                    item.color(),
                    item.colorHex(),
                    item.origPriceUsd(),
                    item.priceUsd(),
                    List.of(),
                    false
            );
        }

        for (String gender : List.of("female", "male")) {
            TryonWardrobeResponse wardrobe = tryonWardrobeService.getWardrobe(gender);
            for (TryonCustomItemView custom : wardrobe.customItems()) {
                if (itemId.equals(custom.itemId())) {
                    return new ResolvedItem(
                            custom.itemId(),
                            custom.name(),
                            custom.name(),
                            normalizeSlot(custom.slot()),
                            null,
                            custom.colorHex(),
                            custom.origPriceUsd(),
                            custom.priceUsd(),
                            List.of(),
                            true
                    );
                }
            }
        }

        throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "未找到商品: " + itemId);
    }

    private Optional<TryonWardrobeItem> findWardrobeBuiltin(String itemId) {
        for (String gender : List.of("female", "male")) {
            TryonWardrobeResponse wardrobe = tryonWardrobeService.getWardrobe(gender);
            for (TryonWardrobeItem item : wardrobe.tops()) {
                if (itemId.equals(item.itemId()) && !item.custom()) {
                    return Optional.of(item);
                }
            }
            for (TryonWardrobeItem item : wardrobe.bottoms()) {
                if (itemId.equals(item.itemId()) && !item.custom()) {
                    return Optional.of(item);
                }
            }
        }
        return Optional.empty();
    }

    private static int computeColorScore(ResolvedItem top, ResolvedItem bottom) {
        float[] topHsb = hsbFromHex(top.colorHex());
        float[] bottomHsb = hsbFromHex(bottom.colorHex());
        if (topHsb == null || bottomHsb == null) {
            return 84;
        }
        double hueTop = topHsb[0] * 360.0;
        double hueBottom = bottomHsb[0] * 360.0;
        double diff = Math.abs(hueTop - hueBottom);
        double hueDistance = Math.min(diff, 360.0 - diff);
        double closeness = 1.0 - hueDistance / 180.0;
        double complementarity = Math.abs(hueDistance - 180.0) / 180.0;
        double affinity = Math.max(closeness, complementarity);
        return clampScore((int) Math.round(70.0 + 29.0 * affinity));
    }

    private static int computeSlimmingScore(ResolvedItem top, ResolvedItem bottom) {
        int score = 72;
        score += slimmingKeywordPoints(top);
        score += slimmingKeywordPoints(bottom);
        if ("top".equals(top.slot()) && "bottom".equals(bottom.slot())) {
            score += 4;
        }
        if (containsKeyword(bottom, "高腰")) {
            score += 3;
        }
        return clampScore(score);
    }

    private static int slimmingKeywordPoints(ResolvedItem item) {
        int points = 0;
        if (containsKeyword(item, "高腰")) {
            points += 6;
        }
        if (containsKeyword(item, "显瘦")) {
            points += 5;
        }
        if (containsKeyword(item, "阔腿")) {
            points += 5;
        }
        if (containsKeyword(item, "a字")) {
            points += 4;
        }
        if (containsKeyword(item, "直筒")) {
            points += 4;
        }
        if (containsKeyword(item, "收腰")) {
            points += 4;
        }
        if (containsKeyword(item, "修身")) {
            points += 4;
        }
        if (containsKeyword(item, "半身裙")) {
            points += 3;
        }
        if (containsKeyword(item, "西装裤")) {
            points += 3;
        }
        if (containsKeyword(item, "长款") || containsKeyword(item, "长裙")) {
            points += 3;
        }
        if (containsKeyword(item, "百褶")) {
            points += 2;
        }
        return points;
    }

    private static int computeSceneScore(ResolvedItem top, ResolvedItem bottom) {
        Set<String> topTags = normalizedTags(top.tags());
        Set<String> bottomTags = normalizedTags(bottom.tags());
        int commonCount = 0;
        for (String tag : topTags) {
            if (bottomTags.contains(tag)) {
                commonCount++;
            }
        }
        int score = 70 + Math.min(commonCount, 3) * 6;
        String text = (combinedText(top) + " " + combinedText(bottom)).toLowerCase(Locale.ROOT);
        int sceneHits = 0;
        for (String word : SCENE_WORDS) {
            if (text.contains(word)) {
                sceneHits++;
            }
        }
        score += Math.min(sceneHits, 2) * 4;
        return clampScore(score);
    }

    private static String computeStyleTitle(
            String gender,
            ResolvedItem top,
            ResolvedItem bottom,
            Optional<HiddenSetRule> hiddenOpt) {
        if (hiddenOpt.isPresent()) {
            HiddenSetRule rule = hiddenOpt.get();
            if (rule.analysisOverride() != null
                    && rule.analysisOverride().styleTag() != null
                    && !rule.analysisOverride().styleTag().isBlank()) {
                return rule.analysisOverride().styleTag();
            }
        }
        String text = (combinedText(top) + " " + combinedText(bottom)).toLowerCase(Locale.ROOT);
        if (text.contains("派对")) {
            return "派对吸睛焦点";
        }
        if (text.contains("通勤")) {
            return "female".equals(gender) ? "都市松弛感千金" : "都市质感型男";
        }
        if (text.contains("运动")) {
            return "轻运动活力玩家";
        }
        return "百搭氛围感穿搭";
    }

    private static List<String> buildHighlights(
            ResolvedItem top,
            ResolvedItem bottom,
            Optional<HiddenSetRule> hiddenOpt) {
        String colorHighlight = top.nameZh() + "的" + displayColor(top) + "与"
                + bottom.nameZh() + "的" + displayColor(bottom) + "形成" + colorRelation(top, bottom)
                + "，色彩层次一眼高级。";

        String bottomText = combinedText(bottom).toLowerCase(Locale.ROOT);
        String waistWord;
        if (bottomText.contains("高腰")) {
            waistWord = "高腰剪裁";
        } else if (bottomText.contains("收腰")) {
            waistWord = "收腰剪裁";
        } else {
            waistWord = "利落腰线设计";
        }
        String waistHighlight = top.nameZh() + "搭配" + bottom.nameZh() + "，" + waistWord
                + "自然抬高视觉腰线，上短下长比例更显高显瘦。";

        String materialHighlight = top.nameZh() + "的" + materialWord(top, true) + "与"
                + bottom.nameZh() + "的" + materialWord(bottom, false) + "形成材质反差，整体层次更立体。";

        List<String> highlights = new ArrayList<>(3);
        String first = colorHighlight;
        if (hiddenOpt.isPresent()) {
            HiddenSetRule rule = hiddenOpt.get();
            if (rule.analysisOverride() != null
                    && rule.analysisOverride().highlights() != null
                    && !rule.analysisOverride().highlights().isEmpty()) {
                String overrideFirst = rule.analysisOverride().highlights().get(0);
                if (overrideFirst != null && !overrideFirst.isBlank()) {
                    first = overrideFirst;
                }
            }
        }
        highlights.add(first);
        highlights.add(waistHighlight);
        highlights.add(materialHighlight);
        return List.copyOf(highlights);
    }

    private static String colorRelation(ResolvedItem top, ResolvedItem bottom) {
        float[] topHsb = hsbFromHex(top.colorHex());
        float[] bottomHsb = hsbFromHex(bottom.colorHex());
        if (topHsb == null || bottomHsb == null) {
            return "层次分明";
        }
        double diff = Math.abs(topHsb[0] * 360.0 - bottomHsb[0] * 360.0);
        double hueDistance = Math.min(diff, 360.0 - diff);
        if (hueDistance <= 30.0) {
            return "同色系深浅呼应";
        }
        if (hueDistance >= 150.0) {
            return "冷暖互补撞色";
        }
        return "邻近色柔和过渡";
    }

    private static String materialWord(ResolvedItem item, boolean top) {
        String text = combinedText(item).toLowerCase(Locale.ROOT);
        if (text.contains("缎面")) {
            return "缎面光泽";
        }
        if (text.contains("针织") || text.contains("开衫")) {
            return "针织柔软";
        }
        if (text.contains("亮片")) {
            return "亮片闪耀";
        }
        if (text.contains("牛津纺")) {
            return "牛津纺挺括感";
        }
        if (text.contains("polo") || text.contains("t恤") || text.contains("polo衫")) {
            return "细密针织";
        }
        if (text.contains("卫衣")) {
            return "休闲卫衣";
        }
        if (text.contains("西装裤")) {
            return "垂坠西装面料";
        }
        if (text.contains("牛仔")) {
            return "丹宁硬朗";
        }
        if (text.contains("百褶")) {
            return "百褶裙摆";
        }
        if (text.contains("a字")) {
            return "A字廓形";
        }
        if (text.contains("阔腿")) {
            return "阔腿垂坠";
        }
        if (text.contains("工装")) {
            return "工装机能";
        }
        if (text.contains("束脚")) {
            return "束脚利落";
        }
        if (text.contains("衬衫")) {
            return "衬衫挺括";
        }
        if (text.contains("半身裙")) {
            return "半身裙轻盈";
        }
        return top ? "利落上衣质感" : "顺垂下装质感";
    }

    private static String displayColor(ResolvedItem item) {
        if (item.colorName() != null && !item.colorName().isBlank()) {
            return item.colorName().trim();
        }
        if (item.colorHex() != null && !item.colorHex().isBlank()) {
            return item.colorHex().trim();
        }
        return "柔和色";
    }

    private static float[] hsbFromHex(String hex) {
        if (hex == null) {
            return null;
        }
        String text = hex.trim();
        if (text.startsWith("#")) {
            text = text.substring(1);
        }
        if (text.length() != 6) {
            return null;
        }
        try {
            int rgb = Integer.parseInt(text, 16);
            int r = (rgb >> 16) & 0xFF;
            int g = (rgb >> 8) & 0xFF;
            int b = rgb & 0xFF;
            return Color.RGBtoHSB(r, g, b, null);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static boolean containsKeyword(ResolvedItem item, String keyword) {
        return combinedText(item).toLowerCase(Locale.ROOT).contains(keyword);
    }

    private static String combinedText(ResolvedItem item) {
        StringBuilder sb = new StringBuilder();
        if (item.nameZh() != null) {
            sb.append(item.nameZh()).append(' ');
        }
        if (item.nameEn() != null) {
            sb.append(item.nameEn()).append(' ');
        }
        for (String tag : item.tags()) {
            if (tag != null) {
                sb.append(tag).append(' ');
            }
        }
        return sb.toString();
    }

    private static Set<String> normalizedTags(List<String> tags) {
        Set<String> result = new HashSet<>();
        for (String tag : tags) {
            if (tag != null && !tag.isBlank()) {
                result.add(tag.trim().toLowerCase(Locale.ROOT));
            }
        }
        return result;
    }

    private static List<String> safeTags(List<String> tags) {
        if (tags == null || tags.isEmpty()) {
            return List.of();
        }
        return tags.stream().filter(tag -> tag != null && !tag.isBlank()).toList();
    }

    private static String normalizeSlot(String slot) {
        return slot == null ? "" : slot.trim().toLowerCase(Locale.ROOT);
    }

    private static int clampScore(int score) {
        return Math.max(70, Math.min(99, score));
    }

    private static BigDecimal round2(double value) {
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP);
    }

    private static String formatMoney(BigDecimal amount) {
        if (amount == null) {
            return "0.00";
        }
        return amount.setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    private record ResolvedItem(
            String itemId,
            String nameZh,
            String nameEn,
            String slot,
            String colorName,
            String colorHex,
            double origPriceUsd,
            double priceUsd,
            List<String> tags,
            boolean custom
    ) {
    }
}
