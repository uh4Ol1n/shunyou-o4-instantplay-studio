// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd;

import com.o4.ootd.model.TryonModels.HiddenSetRule;
import com.o4.ootd.model.TryonModels.TryonWardrobeItem;
import com.o4.ootd.model.TryonModels.TryonWardrobeResponse;
import com.o4.ootd.service.HiddenSetService;
import com.o4.ootd.service.TryonPathValidator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class HiddenSetWardrobeTests {

    @TempDir
    static Path tempRoot;

    private static Path currentTryonRoot;
    private static Path currentCartRoot;
    private static Path currentPlazaRoot;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws IOException {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        currentTryonRoot = tempRoot.resolve("tryon-hidden-" + suffix);
        currentCartRoot = tempRoot.resolve("cart-hidden-" + suffix);
        currentPlazaRoot = tempRoot.resolve("plaza-hidden-" + suffix);
        Files.createDirectories(currentTryonRoot);
        Files.createDirectories(currentCartRoot);
        Files.createDirectories(currentPlazaRoot);
        registry.add("tryon.storage.root", () -> currentTryonRoot.toString());
        registry.add("o4.runtime.cart-root", () -> currentCartRoot.toString());
        registry.add("o4.runtime.plaza-root", () -> currentPlazaRoot.toString());
    }

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private TryonPathValidator pathValidator;

    @Autowired
    private HiddenSetService hiddenSetService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build();
    }

    @Test
    void wardrobeIncludesHiddenSetsAndPreservesBuiltinWardrobeContract() throws Exception {
        // 1. Female wardrobe
        MvcResult femaleRes = mockMvc.perform(get("/api/tryon/wardrobe").param("gender", "female"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hiddenSets.length()").value(3))
                .andReturn();
        TryonWardrobeResponse female = objectMapper.readValue(
                femaleRes.getResponse().getContentAsString(), TryonWardrobeResponse.class);
        assertEquals("female", female.gender());
        assertEquals(5, female.maxCustomItems());
        assertEquals(0, female.customCount());
        assertEquals(List.of("C004", "C008", "C003", "C071", "C072", "C073", "C074", "C075", "C091", "C111", "C112"),
                female.tops().stream().map(TryonWardrobeItem::itemId).toList());
        assertEquals(List.of("C002", "C006", "C062", "C081", "C082", "C083", "C084", "C085", "C101", "C121", "C122"),
                female.bottoms().stream().map(TryonWardrobeItem::itemId).toList());
        assertEquals(144, female.matrixMap().size());
        assertEquals("assets/tryon/NONE_NONE.webp", female.matrixMap().get("NONE_NONE"));
        assertEquals("assets/tryon/C091_C101.webp", female.matrixMap().get("C091_C101"));
        assertEquals("assets/tryon/C111_C121.webp", female.matrixMap().get("C111_C121"));
        assertEquals("assets/tryon/C112_C122.webp", female.matrixMap().get("C112_C122"));
        assertEquals("assets/tryon/C111_C122.webp", female.matrixMap().get("C111_C122"));
        assertEquals("assets/tryon/C112_C121.webp", female.matrixMap().get("C112_C121"));

        assertEquals(3, female.hiddenSets().size());
        HiddenSetRule femaleRule = female.hiddenSets().get(0);
        assertEquals("HS_FEMALE_COS", femaleRule.setId());
        assertEquals("female", femaleRule.gender());
        assertEquals("C091", femaleRule.requiredTopId());
        assertEquals("C101", femaleRule.requiredBottomId());
        assertEquals(List.of("雾蓝胸衣", "六层蓬蓬裙"), femaleRule.requiredTraits());
        assertEquals("assets/tryon/C091_C101.webp", femaleRule.transformImageUrl());
        assertEquals("雾蓝瓷偶 · 珍珠茶会", femaleRule.setTitle());
        assertEquals("雾蓝蕾丝蝴蝶结珍珠发箍黑长直", femaleRule.hairDesc());
        assertEquals("白蕾丝短袜配雾蓝交叉绑带玛丽珍鞋", femaleRule.shoesDesc());
        assertEquals("双手轻提六层蓬蓬裙摆茶会 Pose", femaleRule.poseDesc());
        assertEquals("✨ 隐藏限定", femaleRule.plazaBadgeText());
        assertFalse(femaleRule.placeholder());
        assertNotNull(femaleRule.analysisOverride());
        assertEquals("🌟 隐藏限定 · 雾蓝瓷偶", femaleRule.analysisOverride().styleTag());
        assertEquals(1, femaleRule.analysisOverride().highlights().size());
        assertEquals("雾蓝珍珠蕾丝胸衣与六层蕾丝蓬蓬裙触发隐藏羁绊，造型师为您换上瓷偶茶会发型、玛丽珍鞋与轻旋 Pose！",
                femaleRule.analysisOverride().highlights().get(0));

        HiddenSetRule heronRule = female.hiddenSets().get(1);
        assertEquals("HS_FEMALE_HERON", heronRule.setId());
        assertEquals("C111", heronRule.requiredTopId());
        assertEquals("C121", heronRule.requiredBottomId());
        assertEquals("assets/tryon/C111_C121.webp", heronRule.transformImageUrl());
        assertEquals("霜雪白鹭 · 绯樱雅舞", heronRule.setTitle());
        assertFalse(heronRule.placeholder());

        HiddenSetRule letterRule = female.hiddenSets().get(2);
        assertEquals("HS_FEMALE_LETTER", letterRule.setId());
        assertEquals("C112", letterRule.requiredTopId());
        assertEquals("C122", letterRule.requiredBottomId());
        assertEquals("assets/tryon/C112_C122.webp", letterRule.transformImageUrl());
        assertEquals("花时来信 · 晴樱漫旅", letterRule.setTitle());
        assertFalse(letterRule.placeholder());

        // 2. Male wardrobe
        MvcResult maleRes = mockMvc.perform(get("/api/tryon/wardrobe").param("gender", "male"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hiddenSets.length()").value(3))
                .andReturn();
        TryonWardrobeResponse male = objectMapper.readValue(
                maleRes.getResponse().getContentAsString(), TryonWardrobeResponse.class);
        assertEquals("male", male.gender());
        assertEquals(List.of("C013", "C014", "C018"),
                male.tops().stream().map(TryonWardrobeItem::itemId).toList());
        assertEquals(List.of("M002", "C012", "C016"),
                male.bottoms().stream().map(TryonWardrobeItem::itemId).toList());
        assertEquals(16, male.matrixMap().size());
        assertEquals("assets/tryon-male/NONE_NONE.webp", male.matrixMap().get("NONE_NONE"));
        assertEquals("assets/tryon-male/C018_M002.webp", male.matrixMap().get("C018_M002"));

        assertEquals(3, male.hiddenSets().size());
        HiddenSetRule maleRule = male.hiddenSets().get(0);
        assertEquals("HS_MALE_STAGE", maleRule.setId());
        assertEquals("male", maleRule.gender());
        assertEquals("T007", maleRule.requiredTopId());
        assertEquals("K008", maleRule.requiredBottomId());
        assertEquals(List.of("黑卫衣", "灰背带裤"), maleRule.requiredTraits());
        assertEquals("assets/tryon-male/T007_K008.webp", maleRule.transformImageUrl());
        assertEquals("练习生舞台 · 全能偶像", maleRule.setTitle());
        assertEquals("雾感烟灰蓬松中分微卷发配极简银耳骨夹", maleRule.hairDesc());
        assertEquals("黑色质感亮面皮质乐福鞋配黑袜", maleRule.shoesDesc());
        assertEquals("黑高领银吊牌配烟灰纯白背带西裤聚光定格", maleRule.poseDesc());
        assertEquals("✨ 隐藏限定", maleRule.plazaBadgeText());
        assertFalse(maleRule.placeholder());
        assertNotNull(maleRule.analysisOverride());
        assertEquals("🌟 隐藏限定 · 舞台王牌", maleRule.analysisOverride().styleTag());
        assertEquals(1, maleRule.analysisOverride().highlights().size());

        HiddenSetRule suitRule = male.hiddenSets().get(1);
        assertEquals("HS_MALE_SUIT", suitRule.setId());
        assertEquals("male", suitRule.gender());
        assertEquals("T005", suitRule.requiredTopId());
        assertEquals("K005", suitRule.requiredBottomId());
        assertEquals("assets/tryon-male/T005_K005.webp", suitRule.transformImageUrl());
        assertEquals("午夜流金 · 摩登绅士", suitRule.setTitle());
        assertEquals("✨ 隐藏限定", suitRule.plazaBadgeText());
        assertFalse(suitRule.placeholder());

        HiddenSetRule campusRule = male.hiddenSets().get(2);
        assertEquals("HS_MALE_CAMPUS", campusRule.setId());
        assertEquals("male", campusRule.gender());
        assertEquals("T002", campusRule.requiredTopId());
        assertEquals("K007", campusRule.requiredBottomId());
        assertEquals("assets/tryon-male/T002_K007.webp", campusRule.transformImageUrl());
        assertEquals("盛夏晴空 · 青春返场", campusRule.setTitle());
        assertEquals("✨ 隐藏限定", campusRule.plazaBadgeText());
        assertFalse(campusRule.placeholder());
    }

    @Test
    void staticHiddenTransformImagesServedDirectlyAndDoNotCopyToRuntimeDir() throws Exception {
        // 运行时目录不再生成任何隐藏套装拷贝或 .hidden-seed-manifest.json
        assertFalse(Files.exists(currentTryonRoot.resolve(".hidden-seed-manifest.json")));
        assertFalse(Files.exists(currentTryonRoot.resolve("male").resolve("HIDDEN_STAGE.webp")));
        assertFalse(Files.exists(currentTryonRoot.resolve("male").resolve("HIDDEN_SUIT.webp")));
        assertFalse(Files.exists(currentTryonRoot.resolve("male").resolve("HIDDEN_CAMPUS.webp")));
        assertFalse(Files.exists(currentTryonRoot.resolve("female").resolve("HIDDEN_COS.webp")));
        assertFalse(Files.exists(currentTryonRoot.resolve("female").resolve("HIDDEN_HERON.webp")));
        assertFalse(Files.exists(currentTryonRoot.resolve("female").resolve("HIDDEN_LETTER.webp")));

        // 6 张标准组合静态图直接返回 HTTP 200 且内容即为正式变身图
        Map<String, String> standardToOfficial = Map.of(
                "assets/tryon/C091_C101.webp", "src/main/resources/static/assets/tryon/HIDDEN_COS.webp",
                "assets/tryon/C111_C121.webp", "src/main/resources/static/assets/tryon/HIDDEN_HERON.webp",
                "assets/tryon/C112_C122.webp", "src/main/resources/static/assets/tryon/HIDDEN_LETTER.webp",
                "assets/tryon-male/T007_K008.webp", "src/main/resources/static/assets/tryon-male/HIDDEN_STAGE.webp",
                "assets/tryon-male/T005_K005.webp", "src/main/resources/static/assets/tryon-male/HIDDEN_SUIT.webp",
                "assets/tryon-male/T002_K007.webp", "src/main/resources/static/assets/tryon-male/HIDDEN_CAMPUS.webp"
        );
        for (Map.Entry<String, String> entry : standardToOfficial.entrySet()) {
            byte[] expectedBytes = Files.readAllBytes(Path.of(entry.getValue()));
            MvcResult res = mockMvc.perform(get("/" + entry.getKey()))
                    .andExpect(status().isOk())
                    .andReturn();
            assertArrayEquals(expectedBytes, res.getResponse().getContentAsByteArray(),
                    "Static matrix image must match official hidden transform art: " + entry.getKey());
        }

        // 女模 matrixMap 中的 3 条标准路径与 hiddenSets 的 transformImageUrl 100% 一致
        MvcResult femaleRes = mockMvc.perform(get("/api/tryon/wardrobe").param("gender", "female"))
                .andExpect(status().isOk())
                .andReturn();
        TryonWardrobeResponse female = objectMapper.readValue(
                femaleRes.getResponse().getContentAsString(), TryonWardrobeResponse.class);
        for (HiddenSetRule rule : female.hiddenSets()) {
            String key = rule.requiredTopId() + "_" + rule.requiredBottomId();
            assertEquals(female.matrixMap().get(key), rule.transformImageUrl());
        }
    }

    @Test
    void hiddenSetsConfigHotReloadsWhenFileModified() throws Exception {
        Path configFile = currentTryonRoot.resolve("hidden-sets.json");
        assertTrue(Files.isRegularFile(configFile));

        List<HiddenSetRule> initialMale = hiddenSetService.listForGender("male");
        assertEquals(3, initialMale.size());
        HiddenSetRule original = initialMale.get(0);
        assertEquals("练习生舞台 · 全能偶像", original.setTitle());

        HiddenSetRule modified = new HiddenSetRule(
                original.setId(),
                original.gender(),
                original.requiredTopId(),
                original.requiredBottomId(),
                original.requiredTraits(),
                original.transformImageUrl(),
                "热加载后的舞台羁绊",
                original.hairDesc(),
                original.shoesDesc(),
                original.poseDesc(),
                original.analysisOverride(),
                original.plazaBadgeText(),
                original.placeholder()
        );
        HiddenSetRule extraFemale = new HiddenSetRule(
                "HS_EXTRA_TEST",
                "female",
                "C004",
                "C002",
                List.of("测试"),
                "assets/tryon/C004_C002.webp",
                "热加载新增女装规则",
                "发型",
                "鞋履",
                "姿势",
                original.analysisOverride(),
                "✨ 隐藏限定",
                true
        );
        Files.writeString(configFile,
                objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(List.of(modified, extraFemale)),
                StandardCharsets.UTF_8);
        bumpMtime(configFile);

        List<HiddenSetRule> reloadedMale = hiddenSetService.listForGender("male");
        assertEquals(1, reloadedMale.size());
        assertEquals("热加载后的舞台羁绊", reloadedMale.get(0).setTitle());

        List<HiddenSetRule> reloadedFemale = hiddenSetService.listForGender("female");
        assertEquals(1, reloadedFemale.size());
        assertEquals("HS_EXTRA_TEST", reloadedFemale.get(0).setId());
        assertEquals("热加载新增女装规则", reloadedFemale.get(0).setTitle());

        mockMvc.perform(get("/api/tryon/wardrobe").param("gender", "male"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hiddenSets[0].setTitle").value("热加载后的舞台羁绊"));
    }

    @Test
    void brokenHotReloadKeepsPreviousRules() throws Exception {
        List<HiddenSetRule> before = hiddenSetService.listForGender("male");
        assertEquals(3, before.size());
        assertEquals("练习生舞台 · 全能偶像", before.get(0).setTitle());

        Path configFile = currentTryonRoot.resolve("hidden-sets.json");
        Files.writeString(configFile, "{\"broken\": [", StandardCharsets.UTF_8);
        bumpMtime(configFile);

        List<HiddenSetRule> after = hiddenSetService.listForGender("male");
        assertEquals(3, after.size());
        assertEquals("练习生舞台 · 全能偶像", after.get(0).setTitle());
    }

    @Test
    void corruptHiddenSetsConfigBacksUpAndReseedsOnInit() throws Exception {
        Path isolated = tempRoot.resolve("iso-corrupt-" + UUID.randomUUID().toString().substring(0, 8));
        Files.createDirectories(isolated);
        Path configFile = isolated.resolve("hidden-sets.json");
        Files.writeString(configFile, "{\"not\": \"an array\"", StandardCharsets.UTF_8);

        HiddenSetService service = new HiddenSetService(isolated.toString(), pathValidator, objectMapper);
        assertDoesNotThrow(service::init);

        List<Path> backups;
        try (Stream<Path> stream = Files.list(isolated)) {
            backups = stream
                    .filter(path -> path.getFileName().toString().startsWith("hidden-sets.json.corrupt."))
                    .toList();
        }
        assertEquals(1, backups.size(), "Corrupt hidden-sets.json must be backed up");

        assertTrue(Files.isRegularFile(configFile), "Clean hidden-sets.json must be recreated");
        assertEquals(3, service.listForGender("female").size());
        assertEquals(3, service.listForGender("male").size());
        assertEquals("练习生舞台 · 全能偶像", service.listForGender("male").get(0).setTitle());
        assertEquals("assets/tryon-male/T007_K008.webp", service.listForGender("male").get(0).transformImageUrl());
        assertEquals("assets/tryon/C091_C101.webp", service.listForGender("female").get(0).transformImageUrl());
        assertFalse(Files.exists(isolated.resolve(".hidden-seed-manifest.json")));
        assertFalse(Files.exists(isolated.resolve("male").resolve("HIDDEN_STAGE.webp")));
        assertFalse(Files.exists(isolated.resolve("female").resolve("HIDDEN_COS.webp")));

        // Exact builtin matching; custom IDs never trigger hidden sets
        assertTrue(service.matchRule("male", "T007", "K008").isPresent());
        assertTrue(service.matchRule("male", "C018", "M002").isEmpty());
        assertTrue(service.matchRule("male", "T005", "K005").isPresent());
        assertTrue(service.matchRule("male", "T002", "K007").isPresent());
        assertTrue(service.matchRule("male", "T005", "K007").isEmpty());
        assertTrue(service.matchRule("male", "T002", "K005").isEmpty());
        assertTrue(service.matchRule("female", "C091", "C101").isPresent());
        assertTrue(service.matchRule("female", "C111", "C121").isPresent());
        assertTrue(service.matchRule("female", "C112", "C122").isPresent());
        assertTrue(service.matchRule("female", "C111", "C122").isEmpty());
        assertTrue(service.matchRule("female", "C003", "C062").isEmpty());
        assertTrue(service.matchRule("male", "U201", "K008").isEmpty());
        assertTrue(service.matchRule("female", "C091", "CI201").isEmpty());
        assertTrue(service.matchRule("male", "T007", "C002").isEmpty());
        assertTrue(service.matchRule("unknown", "T007", "K008").isEmpty());
    }

    @Test
    void sevenArgCompatibilityConstructorAndNullHiddenSetsWork() {
        TryonWardrobeResponse legacy = new TryonWardrobeResponse(
                "female", 5, 0,
                List.of(),
                List.of(),
                List.of(),
                Map.of("NONE_NONE", "assets/tryon/NONE_NONE.webp")
        );
        assertEquals("female", legacy.gender());
        assertEquals(1, legacy.matrixMap().size());
        assertTrue(legacy.hiddenSets().isEmpty());

        JsonNode legacyNode = objectMapper.readTree(objectMapper.writeValueAsString(legacy));
        assertTrue(legacyNode.has("hiddenSets"));
        assertTrue(legacyNode.get("hiddenSets").isArray());
        assertEquals(0, legacyNode.get("hiddenSets").size());

        TryonWardrobeResponse withNulls = new TryonWardrobeResponse(
                "male", 5, 0, null, null, null, null, null);
        assertTrue(withNulls.tops().isEmpty());
        assertTrue(withNulls.bottoms().isEmpty());
        assertTrue(withNulls.customItems().isEmpty());
        assertTrue(withNulls.matrixMap().isEmpty());
        assertTrue(withNulls.hiddenSets().isEmpty());

        TryonWardrobeResponse deserializedLegacy = objectMapper.readValue(
                "{\"gender\":\"female\",\"maxCustomItems\":5,\"customCount\":0,"
                        + "\"tops\":[],\"bottoms\":[],\"customItems\":[],\"matrixMap\":{}}",
                TryonWardrobeResponse.class);
        assertTrue(deserializedLegacy.hiddenSets().isEmpty());
    }

    @Test
    void staleRuntimeConfigAutoUpgradesToStaticPathsWhilePreservingCustomRules() throws Exception {
        Path isolated = tempRoot.resolve("iso-upgrade-" + UUID.randomUUID().toString().substring(0, 8));
        Files.createDirectories(isolated);

        HiddenSetRule staleFemale = new HiddenSetRule(
                "HS_FEMALE_COS",
                "female",
                "C004",
                "C002",
                List.of("旧特征"),
                "/runtime-assets/tryon/female/HIDDEN_COS.webp",
                "旧版占位规则",
                "旧发型",
                "旧鞋履",
                "旧姿势",
                null,
                "✨ 隐藏限定",
                true
        );
        HiddenSetRule staleMale = new HiddenSetRule(
                "HS_MALE_STAGE",
                "male",
                "C018",
                "M002",
                List.of("旧黑上衣"),
                "/runtime-assets/tryon/male/HIDDEN_STAGE.webp",
                "旧版练习生规则",
                "旧发型",
                "旧鞋履",
                "旧姿势",
                null,
                "✨ 隐藏限定",
                true
        );
        HiddenSetRule customRule = new HiddenSetRule(
                "HS_CUSTOM_MERCHANT",
                "female",
                "C003",
                "C062",
                List.of("商家自定义"),
                "assets/tryon/C003_C062.webp",
                "商家自定义羁绊",
                "自定义发型",
                "自定义鞋履",
                "自定义姿势",
                null,
                "✨ 定制限定",
                false
        );
        Files.writeString(
                isolated.resolve("hidden-sets.json"),
                objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(List.of(staleFemale, staleMale, customRule)),
                StandardCharsets.UTF_8
        );

        HiddenSetService service = new HiddenSetService(isolated.toString(), pathValidator, objectMapper);
        service.init();

        List<HiddenSetRule> upgradedFemale = service.listForGender("female");
        assertEquals(4, upgradedFemale.size());
        assertEquals("C091", upgradedFemale.get(0).requiredTopId());
        assertEquals("C101", upgradedFemale.get(0).requiredBottomId());
        assertEquals("assets/tryon/C091_C101.webp", upgradedFemale.get(0).transformImageUrl());
        assertEquals("assets/tryon/C111_C121.webp", upgradedFemale.get(1).transformImageUrl());
        assertEquals("assets/tryon/C112_C122.webp", upgradedFemale.get(2).transformImageUrl());
        assertFalse(upgradedFemale.get(0).placeholder());
        assertTrue(upgradedFemale.stream().anyMatch(r -> "HS_CUSTOM_MERCHANT".equals(r.setId())));

        List<HiddenSetRule> upgradedMale = service.listForGender("male");
        assertEquals(3, upgradedMale.size());
        assertEquals("HS_MALE_STAGE", upgradedMale.get(0).setId());
        assertEquals("T007", upgradedMale.get(0).requiredTopId());
        assertEquals("K008", upgradedMale.get(0).requiredBottomId());
        assertEquals("assets/tryon-male/T007_K008.webp", upgradedMale.get(0).transformImageUrl());
        assertEquals("assets/tryon-male/T005_K005.webp", upgradedMale.get(1).transformImageUrl());
        assertEquals("assets/tryon-male/T002_K007.webp", upgradedMale.get(2).transformImageUrl());
        assertFalse(upgradedMale.get(0).placeholder());

        // 验证磁盘上的 hidden-sets.json 已被自动刷写且不含任何 /runtime-assets/ 路径
        String persisted = Files.readString(isolated.resolve("hidden-sets.json"), StandardCharsets.UTF_8);
        assertFalse(persisted.contains("/runtime-assets/tryon/"));
        assertFalse(Files.exists(isolated.resolve(".hidden-seed-manifest.json")));
    }

    private static void bumpMtime(Path configFile) throws IOException {
        long next = Files.getLastModifiedTime(configFile).toMillis() + 2000L;
        Files.setLastModifiedTime(configFile, FileTime.fromMillis(next));
    }
}
