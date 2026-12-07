package com.o4.ootd;

import com.o4.ootd.model.ActivityModels.H5Config;
import com.o4.ootd.model.ActivityModels.OutfitSet;
import com.o4.ootd.model.CatalogItem;
import com.o4.ootd.service.ActivityManagerService;
import com.o4.ootd.service.DataCatalogService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
class OotdCatalogAndOutfitTests {

    private static final Set<String> VALID_SLOTS = Set.of(
            "TOP", "BOTTOM", "DRESS", "OUTER", "SHOES", "ACCESSORY", "OTHER"
    );

    @Autowired
    private DataCatalogService catalogService;

    @Autowired
    private ActivityManagerService activityManager;

    @Autowired
    private WebApplicationContext webApplicationContext;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build();
    }

    @Test
    void allSixtyCatalogItemsHaveDeterministicSlotsAndValidColorHex() {
        List<CatalogItem> items = catalogService.listCatalog(null, 100);
        assertEquals(60, items.size());

        for (CatalogItem item : items) {
            assertNotNull(item.slot(), "slot must not be null for " + item.itemId());
            assertTrue(VALID_SLOTS.contains(item.slot()), "Invalid slot " + item.slot() + " for " + item.itemId());
            assertNotNull(item.colorHex(), "colorHex must not be null for " + item.itemId());
            assertTrue(item.colorHex().matches("^#[0-9A-F]{6}$"),
                    "colorHex must match #RRGGBB for " + item.itemId() + ": " + item.colorHex());
            assertNotEquals("#CCCCCC", item.colorHex(), "All 12 official colors must map explicitly: " + item.color());
        }

        Map<String, Long> slotCounts = items.stream()
                .collect(Collectors.groupingBy(CatalogItem::slot, Collectors.counting()));
        assertEquals(10L, slotCounts.get("TOP"));
        assertEquals(5L, slotCounts.get("BOTTOM"));
        assertEquals(3L, slotCounts.get("DRESS"));
        assertEquals(6L, slotCounts.get("OUTER"));
        assertEquals(6L, slotCounts.get("SHOES"));
        assertEquals(8L, slotCounts.get("ACCESSORY"));
        assertEquals(22L, slotCounts.get("OTHER"));

        Set<String> distinctColors = items.stream().map(CatalogItem::colorHex).collect(Collectors.toSet());
        assertEquals(12, distinctColors.size());

        // Spot checks including skirt vs dress & multi-piece sets
        assertEquals("DRESS", catalogService.findCatalogItem("C001").orElseThrow().slot());
        assertEquals("#E5D8C5", catalogService.findCatalogItem("C001").orElseThrow().colorHex());
        assertEquals("TOP", catalogService.findCatalogItem("C004").orElseThrow().slot());
        assertEquals("#1F5C4A", catalogService.findCatalogItem("C004").orElseThrow().colorHex());
        assertEquals("BOTTOM", catalogService.findCatalogItem("C006").orElseThrow().slot());
        assertEquals("#1F5C4A", catalogService.findCatalogItem("C006").orElseThrow().colorHex());
        assertEquals("OTHER", catalogService.findCatalogItem("C009").orElseThrow().slot());
        assertEquals("SHOES", catalogService.findCatalogItem("C025").orElseThrow().slot());
        assertEquals("ACCESSORY", catalogService.findCatalogItem("C031").orElseThrow().slot());
        assertEquals("OTHER", catalogService.findCatalogItem("C046").orElseThrow().slot());
    }

    @Test
    void curatedOutfitSetsAreValidTopPlusBottomPairsWithExactTotals() {
        List<OutfitSet> sets = catalogService.curateOutfitSets(7);
        assertEquals(7, sets.size());

        for (OutfitSet set : sets) {
            assertNotNull(set.outfitId());
            assertFalse(set.outfitId().isBlank());
            assertNotNull(set.outfitName());
            assertFalse(set.outfitName().isBlank());
            assertNotNull(set.styleTags());
            assertFalse(set.styleTags().isEmpty());
            assertEquals("TOP", set.topItem().slot());
            assertEquals("BOTTOM", set.bottomItem().slot());

            double expectedOrig = BigDecimal.valueOf(set.topItem().origPriceUsd() + set.bottomItem().origPriceUsd())
                    .setScale(2, RoundingMode.HALF_UP).doubleValue();
            double expectedPromo = BigDecimal.valueOf(set.topItem().priceUsd() + set.bottomItem().priceUsd())
                    .setScale(2, RoundingMode.HALF_UP).doubleValue();
            assertEquals(expectedOrig, set.origTotalUsd(), 0.0001);
            assertEquals(expectedPromo, set.promoTotalUsd(), 0.0001);
        }

        assertEquals(58.98, sets.get(0).origTotalUsd(), 0.0001);
        assertEquals(46.98, sets.get(0).promoTotalUsd(), 0.0001);
        assertEquals(37.98, sets.get(6).origTotalUsd(), 0.0001);
        assertEquals(33.98, sets.get(6).promoTotalUsd(), 0.0001);
    }

    @Test
    void activeActivityH5ConfigAndExportMinContract() {
        var activeCfg = activityManager.getActiveRuntime().getConfig();
        H5Config h5 = activeCfg.h5_config();
        assertNotNull(h5);
        assertEquals(6, h5.featuredItems().size());
        assertEquals(7, h5.outfitSets().size());
        h5.featuredItems().forEach(item -> {
            assertNotNull(item.slot());
            assertNotNull(item.colorHex());
        });

        Map<String, Object> minConfig = activityManager.exportMinConfig(activeCfg);
        assertEquals(Set.of("activity_id", "per_user_draws", "per_user_wins", "time_window", "tiers"),
                minConfig.keySet());
        assertFalse(minConfig.containsKey("h5_config"));
    }

    @Test
    void outfitsAndCatalogHttpEndpointsWorkAndHandleEdgeCases() throws Exception {
        mockMvc.perform(get("/api/outfits"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data", hasSize(7)))
                .andExpect(jsonPath("$.data[0].outfitId").value("OOTD_01"))
                .andExpect(jsonPath("$.data[0].topItem.slot").value("TOP"))
                .andExpect(jsonPath("$.data[0].topItem.colorHex").value("#1F5C4A"))
                .andExpect(jsonPath("$.data[0].bottomItem.slot").value("BOTTOM"))
                .andExpect(jsonPath("$.data[0].origTotalUsd").value(58.98))
                .andExpect(jsonPath("$.data[0].promoTotalUsd").value(46.98));

        mockMvc.perform(get("/api/outfits").param("tag", "运动"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].outfitId").value("OOTD_07"));

        mockMvc.perform(get("/api/outfits").param("tag", "  LAVENDER "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].outfitId").value("OOTD_07"));

        mockMvc.perform(get("/api/outfits").param("tag", "不存在的标签"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data", hasSize(0)));

        mockMvc.perform(get("/api/outfits").param("activityId", "active"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data", hasSize(7)));

        mockMvc.perform(get("/api/outfits").param("activityId", "demo_ootd_blackfriday_2026"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data", hasSize(7)));

        mockMvc.perform(get("/api/outfits").param("activityId", "unknown_activity_id"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(40003));

        mockMvc.perform(get("/api/activities/active"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.h5_config.featuredItems", hasSize(6)))
                .andExpect(jsonPath("$.data.h5_config.featuredItems[0].slot").isNotEmpty())
                .andExpect(jsonPath("$.data.h5_config.featuredItems[0].colorHex").isNotEmpty())
                .andExpect(jsonPath("$.data.h5_config.outfitSets", hasSize(7)));

        mockMvc.perform(get("/api/catalog").param("slot", "BOTTOM").param("limit", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data", hasSize(5)))
                .andExpect(jsonPath("$.data[*].slot", everyItem(equalTo("BOTTOM"))))
                .andExpect(jsonPath("$.data[0].colorHex").isNotEmpty());

        mockMvc.perform(get("/api/catalog").param("limit", "60"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data", hasSize(60)))
                .andExpect(jsonPath("$.data[*].slot", everyItem(in(VALID_SLOTS))))
                .andExpect(jsonPath("$.data[*].colorHex", everyItem(matchesPattern("^#[0-9A-F]{6}$"))));
    }
}
