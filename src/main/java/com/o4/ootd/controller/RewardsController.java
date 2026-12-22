// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.controller;

import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.model.CommunityApiException;
import com.o4.ootd.model.CommunityModels.ReferralClaimResponse;
import com.o4.ootd.model.CommunityModels.RewardsChancesResponse;
import com.o4.ootd.service.ActivityManagerService;
import com.o4.ootd.service.ReferralService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * 奖励次数查询控制器：只读返回当前活跃活动的加赠与剩余拆盒机会。
 */
@RestController
@RequestMapping("/api/rewards")
public class RewardsController {

    private final ActivityManagerService activityManagerService;
    private final ReferralService referralService;

    public RewardsController(
            ActivityManagerService activityManagerService,
            ReferralService referralService) {
        this.activityManagerService = activityManagerService;
        this.referralService = referralService;
    }

    @GetMapping("/chances")
    public ResponseEntity<RewardsChancesResponse> getChances(
            @RequestParam(value = "userId", required = false) String userId) {
        String validUserId = requireUserId(userId);
        ActivityRuntime runtime = activityManagerService.getActiveRuntime();
        if (runtime == null) {
            throw new CommunityApiException(HttpStatus.NOT_FOUND, "NO_ACTIVE_ACTIVITY", "当前没有运行中的活动");
        }
        int bonusDraws = runtime.bonusDrawsFor(validUserId);
        int effectiveLimit = runtime.effectiveLimitFor(validUserId);
        int perUserDraws = Math.max(0, effectiveLimit - bonusDraws);
        int drawsUsed = runtime.drawsUsedFor(validUserId);
        int remainingChances = runtime.remainingChancesFor(validUserId);
        String activityId = runtime.getConfig().activity_id();
        return ResponseEntity.ok(new RewardsChancesResponse(
                validUserId,
                activityId,
                perUserDraws,
                bonusDraws,
                effectiveLimit,
                drawsUsed,
                remainingChances
        ));
    }

    @PostMapping("/title-milestone")
    public ResponseEntity<ReferralClaimResponse> claimTitleMilestone(
            @RequestBody(required = false) Map<String, Object> body) {
        return ResponseEntity.ok(referralService.claimTitleMilestone(body));
    }

    private static String requireUserId(String raw) {
        if (raw == null || containsControlChar(raw)) {
            throw invalidParam();
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > 128) {
            throw invalidParam();
        }
        return trimmed;
    }

    private static CommunityApiException invalidParam() {
        return new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "userId 必须是 1–128 个字符的字符串");
    }

    private static boolean containsControlChar(String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c < 0x20 || c == 0x7F) {
                return true;
            }
        }
        return false;
    }
}
