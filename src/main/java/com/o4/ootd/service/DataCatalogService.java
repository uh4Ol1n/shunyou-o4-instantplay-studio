// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.model.ActivityModels.OutfitSet;
import com.o4.ootd.model.CatalogItem;
import com.o4.ootd.model.SiteInfo;
import jakarta.annotation.PostConstruct;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * 启动时加载 classpath:data/sites.csv 与 classpath:data/catalog.csv，
 * 供活动规则校验、跨站点复用与 OOTD 互动挑品使用。
 * 另加载独立补充目录 classpath:data/catalog-extra.csv（H13 路径A：男装16新款，缺失容忍空），
 * 仅供 findCatalogItem 兜底与 listExtraCatalog 使用，base 列表/精选套装保持原样。
 */
@Service
public class DataCatalogService {

    private static final String DEFAULT_COLOR_HEX = "#CCCCCC";

    private static final Map<String, String> COLOR_HEX_MAP = Map.ofEntries(
            Map.entry("燕麦色", "#E5D8C5"),
            Map.entry("酒红", "#722F37"),
            Map.entry("墨绿", "#1F5C4A"),
            Map.entry("薰衣草紫", "#B59EDB"),
            Map.entry("藏青", "#1D2951"),
            Map.entry("焦糖", "#C67D3B"),
            Map.entry("浅粉", "#F4C2C2"),
            Map.entry("雾霾蓝", "#7393B3"),
            Map.entry("象牙白", "#FFFFF0"),
            Map.entry("黑色", "#1C1C1E"),
            Map.entry("浅灰", "#D3D3D3"),
            Map.entry("芥末黄", "#D4A017")
    );

    private static final Map<String, String> SLOT_BY_ITEM_ID = Map.ofEntries(
            Map.entry("C001", "DRESS"),
            Map.entry("C002", "BOTTOM"),
            Map.entry("C003", "OUTER"),
            Map.entry("C004", "TOP"),
            Map.entry("C005", "DRESS"),
            Map.entry("C006", "BOTTOM"),
            Map.entry("C007", "OUTER"),
            Map.entry("C008", "TOP"),
            Map.entry("C009", "OTHER"),
            Map.entry("C010", "OUTER"),
            Map.entry("C011", "TOP"),
            Map.entry("C012", "BOTTOM"),
            Map.entry("C013", "TOP"),
            Map.entry("C014", "TOP"),
            Map.entry("C015", "OUTER"),
            Map.entry("C016", "BOTTOM"),
            Map.entry("C017", "TOP"),
            Map.entry("C018", "TOP"),
            Map.entry("C019", "OTHER"),
            Map.entry("C020", "OUTER"),
            Map.entry("C021", "DRESS"),
            Map.entry("C022", "OTHER"),
            Map.entry("C023", "OTHER"),
            Map.entry("C024", "TOP"),
            Map.entry("C025", "SHOES"),
            Map.entry("C026", "SHOES"),
            Map.entry("C027", "SHOES"),
            Map.entry("C028", "SHOES"),
            Map.entry("C029", "SHOES"),
            Map.entry("C030", "SHOES"),
            Map.entry("C031", "ACCESSORY"),
            Map.entry("C032", "ACCESSORY"),
            Map.entry("C033", "ACCESSORY"),
            Map.entry("C034", "ACCESSORY"),
            Map.entry("C035", "ACCESSORY"),
            Map.entry("C036", "ACCESSORY"),
            Map.entry("C037", "ACCESSORY"),
            Map.entry("C038", "ACCESSORY"),
            Map.entry("C039", "BOTTOM"),
            Map.entry("C040", "TOP"),
            Map.entry("C041", "OUTER"),
            Map.entry("C042", "TOP"),
            Map.entry("C043", "OTHER"),
            Map.entry("C044", "OTHER"),
            Map.entry("C045", "OTHER"),
            Map.entry("C046", "OTHER"),
            Map.entry("C047", "OTHER"),
            Map.entry("C048", "OTHER"),
            Map.entry("C049", "OTHER"),
            Map.entry("C050", "OTHER"),
            Map.entry("C051", "OTHER"),
            Map.entry("C052", "OTHER"),
            Map.entry("C053", "OTHER"),
            Map.entry("C054", "OTHER"),
            Map.entry("C055", "OTHER"),
            Map.entry("C056", "OTHER"),
            Map.entry("C057", "OTHER"),
            Map.entry("C058", "OTHER"),
            Map.entry("C059", "OTHER"),
            Map.entry("C060", "OTHER"),
            // H13 路径A：男装16新款（独立补充目录 catalog-extra.csv），T→TOP、K→BOTTOM
            Map.entry("T001", "TOP"),
            Map.entry("T002", "TOP"),
            Map.entry("T003", "TOP"),
            Map.entry("T004", "TOP"),
            Map.entry("T005", "TOP"),
            Map.entry("T006", "TOP"),
            Map.entry("T007", "TOP"),
            Map.entry("T008", "TOP"),
            Map.entry("K001", "BOTTOM"),
            Map.entry("K002", "BOTTOM"),
            Map.entry("K003", "BOTTOM"),
            Map.entry("K004", "BOTTOM"),
            Map.entry("K005", "BOTTOM"),
            Map.entry("K006", "BOTTOM"),
            Map.entry("K007", "BOTTOM"),
            Map.entry("K008", "BOTTOM")
    );

    /**
     * 补充目录专用色板：与 base 12 色完全隔离，避免改动 base colorHex 断言。
     * 同名颜色（藏青/黑色/焦糖等）在补充目录中使用新款专属色值。
     */
    private static final Map<String, String> EXTRA_COLOR_HEX_MAP = Map.ofEntries(
            Map.entry("奶白", "#F2EDE4"),
            Map.entry("宝蓝", "#2748A0"),
            Map.entry("深灰", "#4A4E55"),
            Map.entry("浅灰", "#CBD0D6"),
            Map.entry("黑色", "#22252A"),
            Map.entry("黑白", "#34373D"),
            Map.entry("卡其", "#B79B72"),
            Map.entry("黑橙", "#C5601F"),
            Map.entry("炭黑", "#2A2B2F"),
            Map.entry("浅蓝", "#8EAED0"),
            Map.entry("烟灰", "#6E7075"),
            Map.entry("棕色", "#8A5A33")
    );

    private final Map<String, SiteInfo> sitesByRegion = new LinkedHashMap<>();
    private final Map<String, String> aliasToRegion = new LinkedHashMap<>();
    private final List<CatalogItem> catalogItems = new ArrayList<>();
    private final Map<String, CatalogItem> catalogById = new LinkedHashMap<>();
    private final List<OutfitSet> curatedOutfits = new ArrayList<>();
    /** H13 路径A：独立补充目录（男装16新款），与 base catalog 完全隔离。 */
    private final List<CatalogItem> extraCatalogItems = new ArrayList<>();
    private final Map<String, CatalogItem> extraCatalogById = new LinkedHashMap<>();

    @PostConstruct
    public void init() {
        loadSites();
        loadCatalog();
        loadExtraCatalog();
    }

    private void loadSites() {
        ClassPathResource resource = new ClassPathResource("data/sites.csv");
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(resource.getInputStream(), StandardCharsets.UTF_8))) {
            String line = reader.readLine(); // skip header
            while ((line = reader.readLine()) != null) {
                if (line.isBlank()) {
                    continue;
                }
                String[] cols = line.split(",", -1);
                if (cols.length < 8) {
                    continue;
                }
                String region = cols[0].trim().toUpperCase(Locale.ROOT);
                String nameZh = cols[1].trim();
                String currency = cols[2].trim().toUpperCase(Locale.ROOT);
                String mainLocale = cols[3].trim();
                List<String> locales = splitPipe(cols[4]);
                String defaultTz = cols[5].trim();
                boolean multiTz = Boolean.parseBoolean(cols[6].trim());
                List<String> aliases = splitPipe(cols[7]);

                SiteInfo info = new SiteInfo(region, nameZh, currency, mainLocale, locales, defaultTz, multiTz, aliases);
                sitesByRegion.put(region, info);
                aliasToRegion.put(region, region);
                for (String alias : aliases) {
                    aliasToRegion.put(alias.toUpperCase(Locale.ROOT), region);
                }
            }
        } catch (IOException e) {
            throw new IllegalStateException("无法加载站点数据 classpath:data/sites.csv", e);
        }
    }

    private void loadCatalog() {
        ClassPathResource resource = new ClassPathResource("data/catalog.csv");
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(resource.getInputStream(), StandardCharsets.UTF_8))) {
            String line = reader.readLine(); // skip header
            while ((line = reader.readLine()) != null) {
                if (line.isBlank()) {
                    continue;
                }
                String[] cols = line.split(",", -1);
                if (cols.length < 10) {
                    continue;
                }
                String itemId = cols[0].trim();
                String nameZh = cols[1].trim();
                String nameEn = cols[2].trim();
                String category = cols[3].trim();
                double priceUsd = Double.parseDouble(cols[4].trim());
                double origPriceUsd = Double.parseDouble(cols[5].trim());
                String color = cols[6].trim();
                String imagePlaceholder = cols[7].trim();
                List<String> tags = splitPipe(cols[8]);
                double rating = Double.parseDouble(cols[9].trim());
                String slot = resolveSlot(itemId, category, nameZh);
                String colorHex = resolveColorHex(color);

                CatalogItem item = new CatalogItem(
                        itemId,
                        nameZh,
                        nameEn,
                        category,
                        priceUsd,
                        origPriceUsd,
                        color,
                        imagePlaceholder,
                        tags,
                        rating,
                        slot,
                        colorHex
                );
                catalogItems.add(item);
                catalogById.put(itemId, item);
            }
        } catch (IOException e) {
            throw new IllegalStateException("无法加载商品目录 classpath:data/catalog.csv", e);
        }
        buildCuratedOutfits();
    }

    /**
     * 加载独立补充目录 classpath:data/catalog-extra.csv（H13 路径A：男装16新款）。
     * 文件缺失或不可读时容忍为空，不影响 base catalog 与精选套装。
     * 补充款仅进入 extraCatalogItems/extraCatalogById，绝不混入 base 列表。
     */
    private void loadExtraCatalog() {
        ClassPathResource resource = new ClassPathResource("data/catalog-extra.csv");
        if (!resource.exists()) {
            return;
        }
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(resource.getInputStream(), StandardCharsets.UTF_8))) {
            String line = reader.readLine(); // skip header
            while ((line = reader.readLine()) != null) {
                if (line.isBlank()) {
                    continue;
                }
                String[] cols = line.split(",", -1);
                if (cols.length < 10) {
                    continue;
                }
                String itemId = cols[0].trim();
                String nameZh = cols[1].trim();
                String nameEn = cols[2].trim();
                String category = cols[3].trim();
                double priceUsd = Double.parseDouble(cols[4].trim());
                double origPriceUsd = Double.parseDouble(cols[5].trim());
                String color = cols[6].trim();
                String imagePlaceholder = cols[7].trim();
                List<String> tags = splitPipe(cols[8]);
                double rating = Double.parseDouble(cols[9].trim());
                String slot = resolveSlot(itemId, category, nameZh);
                String colorHex = EXTRA_COLOR_HEX_MAP.getOrDefault(color, resolveColorHex(color));

                CatalogItem item = new CatalogItem(
                        itemId,
                        nameZh,
                        nameEn,
                        category,
                        priceUsd,
                        origPriceUsd,
                        color,
                        imagePlaceholder,
                        tags,
                        rating,
                        slot,
                        colorHex
                );
                extraCatalogItems.add(item);
                extraCatalogById.put(itemId, item);
            }
        } catch (IOException | RuntimeException e) {
            // 补充目录为加性扩展：加载失败时保持空列表，base 行为不受影响
            extraCatalogItems.clear();
            extraCatalogById.clear();
        }
    }

    private void buildCuratedOutfits() {
        curatedOutfits.clear();
        addCuratedOutfit("OOTD_01", "质感通勤摩登套装", List.of("通勤", "显瘦", "四季", "大促爆款"), "C004", "C002");
        addCuratedOutfit("OOTD_02", "派对闪耀星光套装", List.of("派对", "节日", "长款", "大促爆款"), "C008", "C006");
        addCuratedOutfit("OOTD_03", "法式优雅缎面长裙套装", List.of("通勤", "派对", "长款", "大促爆款"), "C004", "C006");
        addCuratedOutfit("OOTD_04", "街头潮酷工装套装", List.of("街头", "秋冬", "出行", "高评分"), "C014", "C012");
        addCuratedOutfit("OOTD_05", "都市商务休闲套装", List.of("通勤", "商务休闲", "百搭", "大促爆款"), "C013", "C016");
        addCuratedOutfit("OOTD_06", "轻复古丹宁格调套装", List.of("商务休闲", "质感", "百搭", "送礼推荐"), "C018", "C016");
        addCuratedOutfit("OOTD_07", "轻运动活力瑜伽套装", List.of("运动", "透气", "显瘦", "春夏"), "C040", "C039");
    }

    private void addCuratedOutfit(String outfitId, String outfitName, List<String> styleTags, String topId, String bottomId) {
        CatalogItem top = catalogById.get(topId);
        CatalogItem bottom = catalogById.get(bottomId);
        if (top == null || bottom == null) {
            throw new IllegalStateException("精选 OOTD 套装引用了不存在的商品: " + topId + " + " + bottomId);
        }
        if (!"TOP".equals(top.slot()) || !"BOTTOM".equals(bottom.slot())) {
            throw new IllegalStateException("精选 OOTD 套装必须严格为 TOP + BOTTOM: " + outfitId);
        }
        double origTotal = roundUsd(top.origPriceUsd() + bottom.origPriceUsd());
        double promoTotal = roundUsd(top.priceUsd() + bottom.priceUsd());
        curatedOutfits.add(new OutfitSet(
                outfitId,
                outfitName,
                List.copyOf(styleTags),
                top,
                bottom,
                origTotal,
                promoTotal
        ));
    }

    private static double roundUsd(double amount) {
        return BigDecimal.valueOf(amount).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private static String resolveColorHex(String color) {
        if (color == null || color.isBlank()) {
            return DEFAULT_COLOR_HEX;
        }
        return COLOR_HEX_MAP.getOrDefault(color.trim(), DEFAULT_COLOR_HEX);
    }

    private static String resolveSlot(String itemId, String category, String nameZh) {
        String mapped = SLOT_BY_ITEM_ID.get(itemId);
        if (mapped != null) {
            return mapped;
        }
        return inferSlot(category, nameZh);
    }

    private static String inferSlot(String category, String nameZh) {
        String cat = category == null ? "" : category;
        String name = nameZh == null ? "" : nameZh;
        if ("鞋履".equals(cat)) {
            return "SHOES";
        }
        if ("箱包配饰".equals(cat)) {
            return "ACCESSORY";
        }
        if ("家纺".equals(cat) || "家居收纳".equals(cat) || "厨房餐具".equals(cat) || "家居装饰".equals(cat)) {
            return "OTHER";
        }
        if (name.contains("套装") || name.contains("三件装") || name.contains("连体衣")
                || name.contains("浴袍") || name.contains("露营椅") || name.contains("水杯")) {
            return "OTHER";
        }
        if (name.contains("半身") || name.contains("裤")) {
            return "BOTTOM";
        }
        if (name.contains("连衣裙") || name.contains("纱裙")) {
            return "DRESS";
        }
        if (name.contains("大衣") || name.contains("羽绒服") || name.contains("夹克")
                || name.contains("外套") || name.contains("开衫") || name.contains("皮肤衣")) {
            return "OUTER";
        }
        if (name.contains("衬衫") || name.contains("T恤") || name.contains("卫衣")
                || name.contains("上衣") || name.contains("毛衣") || name.contains("Polo")
                || name.contains("文胸")) {
            return "TOP";
        }
        return "OTHER";
    }

    private static List<String> splitPipe(String raw) {
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        return Arrays.stream(raw.split("\\|"))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }

    public Optional<SiteInfo> findSite(String regionOrAlias) {
        if (regionOrAlias == null || regionOrAlias.isBlank()) {
            return Optional.empty();
        }
        String key = aliasToRegion.get(regionOrAlias.trim().toUpperCase(Locale.ROOT));
        return key == null ? Optional.empty() : Optional.ofNullable(sitesByRegion.get(key));
    }

    public List<SiteInfo> listSites() {
        return Collections.unmodifiableList(new ArrayList<>(sitesByRegion.values()));
    }

    public Optional<CatalogItem> findCatalogItem(String itemId) {
        if (itemId == null || itemId.isBlank()) {
            return Optional.empty();
        }
        String key = itemId.trim();
        CatalogItem base = catalogById.get(key);
        if (base != null) {
            return Optional.of(base);
        }
        // H13 路径A：base 优先，补充目录（男装16新款）兜底
        return Optional.ofNullable(extraCatalogById.get(key));
    }

    public List<CatalogItem> listCatalog(String tag, int limit) {
        return listCatalog(tag, null, limit);
    }

    public List<CatalogItem> listCatalog(String tag, String slot, int limit) {
        if (catalogItems.isEmpty() || limit <= 0) {
            return List.of();
        }
        int safeLimit = Math.min(limit, catalogItems.size());
        String slotFilter = (slot == null || slot.isBlank()) ? null : slot.trim().toUpperCase(Locale.ROOT);
        String keyword = (tag == null || tag.isBlank()) ? null : tag.trim().toLowerCase(Locale.ROOT);
        return catalogItems.stream()
                .filter(item -> slotFilter == null || item.slot().equalsIgnoreCase(slotFilter))
                .filter(item -> keyword == null
                        || item.tags().stream().anyMatch(t -> t.toLowerCase(Locale.ROOT).contains(keyword))
                        || item.category().toLowerCase(Locale.ROOT).contains(keyword)
                        || item.nameZh().toLowerCase(Locale.ROOT).contains(keyword)
                        || item.nameEn().toLowerCase(Locale.ROOT).contains(keyword))
                .limit(safeLimit)
                .toList();
    }

    /**
     * H13 路径A：仅返回独立补充目录（男装16新款）。
     * listCatalog/curateOutfitSets/filterOutfits 保持 base-only，不受本方法影响。
     */
    public List<CatalogItem> listExtraCatalog() {
        return Collections.unmodifiableList(new ArrayList<>(extraCatalogItems));
    }

    public List<OutfitSet> curateOutfitSets(int limit) {
        if (curatedOutfits.isEmpty() || limit <= 0) {
            return List.of();
        }
        int safeLimit = Math.min(limit, curatedOutfits.size());
        return List.copyOf(curatedOutfits.subList(0, safeLimit));
    }

    public List<OutfitSet> listOutfits(String tag) {
        return filterOutfits(curatedOutfits, tag);
    }

    public List<OutfitSet> filterOutfits(List<OutfitSet> source, String tag) {
        if (source == null || source.isEmpty()) {
            return List.of();
        }
        if (tag == null || tag.isBlank()) {
            return List.copyOf(source);
        }
        String keyword = tag.trim().toLowerCase(Locale.ROOT);
        return source.stream()
                .filter(set -> matchesOutfitTag(set, keyword))
                .toList();
    }

    private static boolean matchesOutfitTag(OutfitSet set, String keyword) {
        if (set.outfitName() != null && set.outfitName().toLowerCase(Locale.ROOT).contains(keyword)) {
            return true;
        }
        if (set.styleTags() != null && set.styleTags().stream()
                .anyMatch(t -> t != null && t.toLowerCase(Locale.ROOT).contains(keyword))) {
            return true;
        }
        return matchesCatalogKeyword(set.topItem(), keyword) || matchesCatalogKeyword(set.bottomItem(), keyword);
    }

    private static boolean matchesCatalogKeyword(CatalogItem item, String keyword) {
        if (item == null) {
            return false;
        }
        if (item.nameZh() != null && item.nameZh().toLowerCase(Locale.ROOT).contains(keyword)) {
            return true;
        }
        if (item.nameEn() != null && item.nameEn().toLowerCase(Locale.ROOT).contains(keyword)) {
            return true;
        }
        return item.tags() != null && item.tags().stream()
                .anyMatch(t -> t != null && t.toLowerCase(Locale.ROOT).contains(keyword));
    }

    public List<CatalogItem> pickFeaturedItems(String keywordHint, int count) {
        List<CatalogItem> matched = listCatalog(keywordHint, count);
        if (matched.size() >= count) {
            return matched;
        }
        List<CatalogItem> combined = new ArrayList<>(matched);
        for (CatalogItem item : catalogItems) {
            if (combined.size() >= count) {
                break;
            }
            if (combined.stream().noneMatch(existing -> existing.itemId().equals(item.itemId()))) {
                combined.add(item);
            }
        }
        return combined;
    }
}
