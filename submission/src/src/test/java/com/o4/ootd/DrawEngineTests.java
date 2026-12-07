package com.o4.ootd;

import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.engine.ActivityRuntime.DrawOutcome;
import com.o4.ootd.model.ActivityModels.ActivityConfig;
import com.o4.ootd.model.ActivityModels.H5Config;
import com.o4.ootd.model.ActivityModels.H5Theme;
import com.o4.ootd.model.ActivityModels.Limits;
import com.o4.ootd.model.ActivityModels.TierConfig;
import com.o4.ootd.model.ActivityModels.TimeWindow;
import com.o4.ootd.service.ActivityManagerService;
import com.o4.ootd.service.DataCatalogService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class DrawEngineTests {

    @Autowired
    private DataCatalogService catalogService;

    @Autowired
    private ActivityManagerService activityManager;

    @Test
    void loadsOfficialCsvData() {
        assertEquals(23, catalogService.listSites().size());
        assertTrue(catalogService.findSite("UK").isPresent());
        assertEquals("GB", catalogService.findSite("UK").get().region());
        assertEquals(60, catalogService.listCatalog(null, 100).size());
    }

    @Test
    void concurrentDrawsHaveZeroOversellAndExactStats() throws Exception {
        ActivityConfig cfg = new ActivityConfig(
                "o4-test",
                "test_concurrent",
                null,
                "quiz",
                "US",
                List.of("en"),
                "en",
                new TimeWindow("2026-01-01T00:00:00+00:00", "2026-12-31T23:59:59+00:00", "UTC"),
                new Limits(3, 1, "none"),
                List.of(
                        new TierConfig("T1", 0.5, 10, null, null, null),
                        new TierConfig("T2", 0.5, 20, null, null, null)
                ),
                Map.of(),
                List.of(),
                "test",
                new H5Config("ootd_price_box", "t", "h", new H5Theme("#000", "#111", "dark"), 2, List.of(), List.of())
        );

        ActivityRuntime rt = new ActivityRuntime(cfg);
        int userCount = 100;
        int attemptsPerUser = 5; // 2 attempts should get 429
        ExecutorService pool = Executors.newFixedThreadPool(32);
        CountDownLatch ready = new CountDownLatch(1);
        List<Future<DrawOutcome>> futures = new ArrayList<>();

        for (int u = 0; u < userCount; u++) {
            final String uid = "u_" + u;
            for (int a = 0; a < attemptsPerUser; a++) {
                futures.add(pool.submit(() -> {
                    ready.await();
                    return rt.draw(uid);
                }));
            }
        }
        ready.countDown();

        int okCount = 0;
        int rateLimitedCount = 0;
        AtomicInteger t1Wins = new AtomicInteger();
        AtomicInteger t2Wins = new AtomicInteger();
        for (Future<DrawOutcome> f : futures) {
            DrawOutcome out = f.get();
            if (out.httpStatus() == 200) {
                okCount++;
                Object pid = out.body().get("prize_id");
                if ("T1".equals(pid)) {
                    t1Wins.incrementAndGet();
                } else if ("T2".equals(pid)) {
                    t2Wins.incrementAndGet();
                }
            } else if (out.httpStatus() == 429) {
                rateLimitedCount++;
            } else {
                fail("Unexpected HTTP status: " + out.httpStatus());
            }
        }
        pool.shutdown();

        assertEquals(userCount * 3, okCount);
        assertEquals(userCount * 2, rateLimitedCount);
        assertTrue(t1Wins.get() <= 10, "T1 must not oversell");
        assertTrue(t2Wins.get() <= 20, "T2 must not oversell");

        Map<String, Object> stats = rt.stats();
        assertEquals((long) okCount, stats.get("total_draws"));
        assertEquals(userCount, stats.get("unique_users"));
    }

    @Test
    void inProgressUpdatePreservesUserCountsAndIssuedStock() {
        ActivityConfig v1 = new ActivityConfig(
                "o4-test",
                "test_in_progress",
                null,
                "quiz",
                "SG",
                List.of("en"),
                "en",
                new TimeWindow("2026-01-01T00:00:00+08:00", "2026-12-31T23:59:59+08:00", "Asia/Singapore"),
                new Limits(1, null, "none"),
                List.of(new TierConfig("T1", 1.0, 10, null, null, null)),
                Map.of(),
                List.of(),
                "v1",
                null
        );
        ActivityRuntime rt = new ActivityRuntime(v1);

        DrawOutcome first = rt.draw("sg_u1");
        assertEquals(200, first.httpStatus());
        assertEquals("T1", first.body().get("prize_id"));
        assertEquals(0, first.body().get("remaining_chances"));

        DrawOutcome blocked = rt.draw("sg_u1");
        assertEquals(429, blocked.httpStatus());

        // Simulate M02: increase per_user_draws from 1 to 2 in progress
        ActivityConfig v2 = new ActivityConfig(
                v1.schema_version(), v1.activity_id(), v1.source_prompt(), v1.gameplay(),
                v1.region(), v1.locales(), v1.default_locale(), v1.time_window(),
                new Limits(2, null, "none"),
                v1.tiers(), v1.gameplay_rules(), v1.assumptions(), "v2", v1.h5_config()
        );
        rt.applyInProgressUpdate(v2);

        DrawOutcome second = rt.draw("sg_u1");
        assertEquals(200, second.httpStatus());
        assertEquals(0, second.body().get("remaining_chances"));
        assertEquals(2L, rt.stats().get("total_draws"));
        assertEquals(1, rt.stats().get("unique_users"));
    }

    @Test
    void resetRejectsInvalidConfig() {
        assertThrows(IllegalArgumentException.class, () -> activityManager.resetFromRawMap(Map.of()));
    }
}
