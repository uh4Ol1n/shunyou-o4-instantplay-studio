// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd;

import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.model.ActivityModels.ActivityConfig;
import com.o4.ootd.model.ActivityModels.Limits;
import com.o4.ootd.model.ActivityModels.TierConfig;
import com.o4.ootd.model.ActivityModels.TimeWindow;
import com.o4.ootd.model.CartModels.CartItem;
import com.o4.ootd.model.CartModels.CartItemsResponse;
import com.o4.ootd.model.CommunityApiException;
import com.o4.ootd.service.ActivityManagerService;
import com.o4.ootd.service.CartService;
import com.o4.ootd.service.DataCatalogService;
import com.o4.ootd.service.RewardLedgerService;
import com.o4.ootd.service.TryonPathValidator;
import com.o4.ootd.service.TryonWardrobeService;
import com.o4.ootd.service.TryonWorkerClient;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.lang.reflect.Field;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 独立审查红线回归测试：daily 跨期保留加赠、启动台账回灌、持久化失败内存一致性、离线 WebP 原图落盘与重启加载。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class ReviewRedlineTests {

    @TempDir
    static Path tempRoot;

    private static Path currentTryonRoot;
    private static Path currentPlazaRoot;
    private static Path currentCartRoot;
    private static Path currentRewardsRoot;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws IOException {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        currentTryonRoot = tempRoot.resolve("tryon-redline-" + suffix);
        currentPlazaRoot = tempRoot.resolve("plaza-redline-" + suffix);
        currentCartRoot = tempRoot.resolve("cart-redline-" + suffix);
        currentRewardsRoot = tempRoot.resolve("rewards-redline-" + suffix);
        Files.createDirectories(currentTryonRoot);
        Files.createDirectories(currentPlazaRoot);
        Files.createDirectories(currentCartRoot);
        Files.createDirectories(currentRewardsRoot);
        int closedPort = findClosedPort();
        registry.add("tryon.storage.root", () -> currentTryonRoot.toString());
        registry.add("o4.runtime.plaza-root", () -> currentPlazaRoot.toString());
        registry.add("o4.runtime.cart-root", () -> currentCartRoot.toString());
        registry.add("o4.runtime.rewards-root", () -> currentRewardsRoot.toString());
        registry.add("tryon.worker.base-url", () -> "http://127.0.0.1:" + closedPort);
    }

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DataCatalogService dataCatalogService;

    @Autowired
    private TryonPathValidator pathValidator;

    @Autowired
    private TryonWardrobeService tryonWardrobeService;

    @Autowired
    private ActivityManagerService activityManagerService;

    @Test
    void dailyResetPeriodPreservesBonusDrawsAcrossPeriodBoundary() throws Exception {
        ActivityConfig config = buildConfig("daily_bonus_activity", 3, 1, "daily");
        ActivityRuntime runtime = new ActivityRuntime(config);
        String userId = "daily_bonus_user";

        runtime.grantBonusDraws(userId, 2);
        assertEquals(2, runtime.bonusDrawsFor(userId));

        ActivityRuntime.DrawOutcome first = runtime.draw(userId);
        assertEquals(200, first.httpStatus());
        assertEquals(3 + 2 - 1, remainingChances(first));

        // 模拟跨天：把该用户的 lastPeriodKey 改为昨天，下一次 draw 应重置已用次数但保留加赠
        forceLastPeriodKey(runtime, userId, LocalDate.now(ZoneId.of("UTC")).minusDays(1).toString());

        ActivityRuntime.DrawOutcome second = runtime.draw(userId);
        assertEquals(200, second.httpStatus());
        assertEquals(3 + 2 - 1, remainingChances(second));
        assertEquals(2, runtime.bonusDrawsFor(userId));
    }

    @Test
    void startupRehydratesPersistedBonusIntoLedgerAndNewRuntime() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        Path rewardsRoot = tempRoot.resolve("rewards-rehydrate-" + suffix);
        Files.createDirectories(rewardsRoot);
        String ledgerJson = """
                {
                  "entries": [
                    {"activityId": "demoX", "userId": "u", "bonus": 2, "updatedAt": "2026-12-18T10:00:00+08:00"}
                  ],
                  "grants": [
                    {"kind": "REFERRAL", "key": "u|v1", "activityId": "demoX", "userId": "u", "delta": 1, "createdAt": "2026-12-18T10:00:00+08:00"},
                    {"kind": "REFERRAL", "key": "u|v2", "activityId": "demoX", "userId": "u", "delta": 1, "createdAt": "2026-12-18T10:00:01+08:00"}
                  ]
                }
                """;
        Files.writeString(rewardsRoot.resolve("bonus-draws.json"), ledgerJson, StandardCharsets.UTF_8);

        RewardLedgerService ledger = new RewardLedgerService(rewardsRoot.toString(), objectMapper);
        ledger.init();
        assertEquals(2, ledger.bonusFor("demoX", "u"));

        ActivityManagerService manager = new ActivityManagerService(dataCatalogService, ledger);
        manager.registerNewActivity(buildConfig("demoX", 3, 1, "none"), "启动回灌红线测试", true);

        ActivityRuntime runtime = manager.findRuntime("demoX").orElseThrow();
        assertEquals(2, runtime.bonusDrawsFor("u"));
        assertEquals(5, runtime.effectiveLimitFor("u"));
    }

    @Test
    void ledgerPersistFailureThrowsStorageErrorAndKeepsMemoryConsistent() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        Path rewardsRoot = tempRoot.resolve("rewards-fail-" + suffix);
        Path ledgerPath = rewardsRoot.resolve("bonus-draws.json");
        // 把台账文件路径做成目录，使 atomicWrite 的 Files.move 必然失败
        Files.createDirectories(ledgerPath);

        RewardLedgerService ledger = new RewardLedgerService(rewardsRoot.toString(), objectMapper);
        ledger.init();
        ActivityManagerService manager = new ActivityManagerService(dataCatalogService, ledger);
        manager.registerNewActivity(buildConfig("demoFail", 3, 1, "none"), "持久化失败红线测试", true);
        ActivityRuntime runtime = manager.findRuntime("demoFail").orElseThrow();

        // 基线：grant 前台账与运行态均无加赠
        assertEquals(0, ledger.bonusFor("demoFail", "u_fail"));
        assertEquals(0, runtime.bonusDrawsFor("u_fail"));

        CommunityApiException ex = assertThrows(CommunityApiException.class,
                () -> ledger.recordGrant("demoFail", "u_fail", "REFERRAL", "u_fail|v1", 1));
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, ex.getStatus());
        assertEquals("STORAGE_ERROR", ex.getCode());

        // 持久化失败后内存台账与运行态均未被污染
        assertEquals(0, ledger.bonusFor("demoFail", "u_fail"));
        assertEquals(0, runtime.bonusDrawsFor("u_fail"));
        assertEquals(0, ledger.totalGrants("demoFail", "u_fail", "REFERRAL"));
    }

    @Test
    void cartImportOfflineWebpFallbackStoresOriginalBytesAndSurvivesReload() throws Exception {
        int closedPort = findClosedPort();
        TryonWorkerClient offlineClient = new TryonWorkerClient(
                "http://127.0.0.1:" + closedPort, 300L, 1500L, objectMapper);
        Path isolatedCartRoot = tempRoot.resolve("cart-webp-redline-" + UUID.randomUUID().toString().substring(0, 8));
        byte[] webp = Files.readAllBytes(Path.of("src/main/resources/static/assets/tryon/NONE_NONE.webp"));

        CartService service = new CartService(
                isolatedCartRoot.toString(), 30,
                pathValidator, offlineClient, dataCatalogService, tryonWardrobeService,
                activityManagerService, objectMapper);
        service.init();

        CartItem item = service.importItem(
                new MockMultipartFile("file", "offline.webp", "image/webp", webp),
                "离线 WebP 上衣", "female", "top", "#112233", "35.00", "25.00");
        assertEquals("CI201", item.itemId());
        assertEquals("java-fallback", item.cropMode());
        assertEquals("/runtime-assets/cart/CI201.webp", item.thumbUrl());

        Path savedFile = isolatedCartRoot.resolve("CI201.webp");
        assertTrue(Files.isRegularFile(savedFile), "Offline WebP must be persisted as original-image file");
        assertArrayEquals(webp, Files.readAllBytes(savedFile), "Saved bytes must equal uploaded WebP bytes");
        assertFalse(Files.exists(isolatedCartRoot.resolve("CI201.png")));

        CartService reloaded = new CartService(
                isolatedCartRoot.toString(), 30,
                pathValidator, offlineClient, dataCatalogService, tryonWardrobeService,
                activityManagerService, objectMapper);
        reloaded.init();
        CartItemsResponse listing = reloaded.listCartItems("all");
        CartItem reloadedItem = listing.items().stream()
                .filter(it -> "CI201".equals(it.itemId()))
                .findFirst()
                .orElse(null);
        assertNotNull(reloadedItem, "Reloaded cart must keep the offline WebP import");
        assertEquals("/runtime-assets/cart/CI201.webp", reloadedItem.thumbUrl());
        assertEquals("java-fallback", reloadedItem.cropMode());
    }

    private static int remainingChances(ActivityRuntime.DrawOutcome outcome) {
        Object value = outcome.body().get("remaining_chances");
        assertNotNull(value, "remaining_chances must be present");
        return ((Number) value).intValue();
    }

    private static void forceLastPeriodKey(ActivityRuntime runtime, String userId, String periodKey)
            throws ReflectiveOperationException {
        Field usersField = ActivityRuntime.class.getDeclaredField("users");
        usersField.setAccessible(true);
        Map<?, ?> users = (Map<?, ?>) usersField.get(runtime);
        Object userState = users.get(userId);
        assertNotNull(userState, "draw should have created a UserState");
        Field periodField = userState.getClass().getDeclaredField("lastPeriodKey");
        periodField.setAccessible(true);
        periodField.set(userState, periodKey);
    }

    private static int findClosedPort() throws IOException {
        try (ServerSocket socket = new ServerSocket(0)) {
            return socket.getLocalPort();
        }
    }

    private static ActivityConfig buildConfig(
            String activityId, int perUserDraws, Integer perUserWins, String resetPeriod) {
        return new ActivityConfig(
                "o4-v1",
                activityId,
                "review redline test",
                "quiz",
                "US",
                List.of("en"),
                "en",
                new TimeWindow("2020-01-01T00:00:00+00:00", "2099-12-31T23:59:59+00:00", "UTC"),
                new Limits(perUserDraws, perUserWins, resetPeriod),
                List.of(new TierConfig("T1_REDLINE", 1.0, 1000, null, null, null)),
                Map.of(),
                List.of(),
                "review redline test config",
                null
        );
    }
}
