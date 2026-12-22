// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.model.CommunityApiException;
import com.o4.ootd.model.CommunityModels.ReferralClaimResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.concurrent.locks.ReentrantLock;

/**
 * 邀请裂变服务：按 (inviterId|visitorId) 幂等，单人单场最多 3 个有效邀请，
 * 每次成功为邀请人真实增加 1 次拆盒机会（写入持久化台账并同步运行态）。
 */
@Service
public class ReferralService {

    private static final String KIND_REFERRAL = "REFERRAL";
    private static final String KIND_FIRST_SHARE = "FIRST_SHARE";
    private static final String KIND_TITLE_MILESTONE = "TITLE_MILESTONE";
    private static final int MAX_REFERRAL_GRANTS = 3;
    private static final int TITLE_MILESTONE_REQUIRED = 3;

    private final RewardLedgerService rewardLedgerService;
    private final ActivityManagerService activityManagerService;
    private final ReentrantLock claimLock = new ReentrantLock();

    public ReferralService(
            RewardLedgerService rewardLedgerService,
            ActivityManagerService activityManagerService) {
        this.rewardLedgerService = rewardLedgerService;
        this.activityManagerService = activityManagerService;
    }

    public ReferralClaimResponse claim(Map<String, Object> body) {
        if (body == null) {
            throw invalidParam("请求体不能为空");
        }
        String inviterId = requireId(body.get("inviterId"), "inviterId");
        String visitorId = requireId(body.get("visitorId"), "visitorId");
        if (inviterId.equals(visitorId)) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "SELF_REFERRAL", "不能给自己发送邀请");
        }

        ActivityRuntime runtime = activityManagerService.getActiveRuntime();
        if (runtime == null) {
            throw new CommunityApiException(
                    HttpStatus.SERVICE_UNAVAILABLE, "NO_ACTIVE_ACTIVITY", "当前没有运行中的活动");
        }
        String activityId = runtime.getConfig().activity_id();
        String key = inviterId + "|" + visitorId;

        claimLock.lock();
        try {
            return rewardLedgerService.inLifecycle(() -> {
                int existingReferralGrants = rewardLedgerService.totalGrants(activityId, inviterId, KIND_REFERRAL);
                boolean granted = rewardLedgerService.recordGrant(activityId, inviterId, KIND_REFERRAL, key, 1);
                if (granted) {
                    runtime.grantBonusDraws(inviterId, 1);
                }
                String reason;
                if (granted) {
                    reason = null;
                } else if (existingReferralGrants >= MAX_REFERRAL_GRANTS) {
                    reason = "cap_reached";
                } else {
                    reason = "already_claimed";
                }
                int inviterBonusTotal = rewardLedgerService.bonusFor(activityId, inviterId);
                int inviterRemainingChances = runtime.remainingChancesFor(inviterId);
                return new ReferralClaimResponse(granted, reason, inviterBonusTotal, inviterRemainingChances);
            });
        } finally {
            claimLock.unlock();
        }
    }

    public ReferralClaimResponse claimFirstShare(Map<String, Object> body) {
        if (body == null) {
            throw invalidParam("请求体不能为空");
        }
        String userId = requireId(body.get("userId"), "userId");

        ActivityRuntime runtime = activityManagerService.getActiveRuntime();
        if (runtime == null) {
            throw new CommunityApiException(
                    HttpStatus.SERVICE_UNAVAILABLE, "NO_ACTIVE_ACTIVITY", "当前没有运行中的活动");
        }
        String activityId = runtime.getConfig().activity_id();
        String key = "first_share:" + userId;

        claimLock.lock();
        try {
            return rewardLedgerService.inLifecycle(() -> {
                boolean granted = rewardLedgerService.recordGrant(activityId, userId, KIND_FIRST_SHARE, key, 1);
                if (granted) {
                    runtime.grantBonusDraws(userId, 1);
                }
                String reason = granted ? null : "already_claimed";
                int bonusTotal = rewardLedgerService.bonusFor(activityId, userId);
                int remainingChances = runtime.remainingChancesFor(userId);
                return new ReferralClaimResponse(granted, reason, bonusTotal, remainingChances);
            });
        } finally {
            claimLock.unlock();
        }
    }

    public ReferralClaimResponse claimTitleMilestone(Map<String, Object> body) {
        if (body == null) {
            throw invalidParam("请求体不能为空");
        }
        String userId = requireId(body.get("userId"), "userId");
        int unlockedCount = requireIntAtLeast(body.get("unlockedCount"), "unlockedCount", TITLE_MILESTONE_REQUIRED);
        if (unlockedCount < TITLE_MILESTONE_REQUIRED) {
            throw invalidParam("unlockedCount 至少为 " + TITLE_MILESTONE_REQUIRED);
        }

        ActivityRuntime runtime = activityManagerService.getActiveRuntime();
        if (runtime == null) {
            throw new CommunityApiException(
                    HttpStatus.SERVICE_UNAVAILABLE, "NO_ACTIVE_ACTIVITY", "当前没有运行中的活动");
        }
        String activityId = runtime.getConfig().activity_id();
        String key = "title_milestone:" + userId;

        claimLock.lock();
        try {
            return rewardLedgerService.inLifecycle(() -> {
                boolean granted = rewardLedgerService.recordGrant(activityId, userId, KIND_TITLE_MILESTONE, key, 1);
                if (granted) {
                    runtime.grantBonusDraws(userId, 1);
                }
                String reason = granted ? null : "already_claimed";
                int bonusTotal = rewardLedgerService.bonusFor(activityId, userId);
                int remainingChances = runtime.remainingChancesFor(userId);
                return new ReferralClaimResponse(granted, reason, bonusTotal, remainingChances);
            });
        } finally {
            claimLock.unlock();
        }
    }

    private static int requireIntAtLeast(Object raw, String field, int minValue) {
        if (raw instanceof Integer i) {
            if (i < minValue) {
                throw invalidParam(field + " 必须为不小于 " + minValue + " 的整数");
            }
            return i;
        }
        if (raw instanceof Long l) {
            if (l < minValue || l > Integer.MAX_VALUE) {
                throw invalidParam(field + " 必须为不小于 " + minValue + " 的整数");
            }
            return l.intValue();
        }
        throw invalidParam(field + " 必须为不小于 " + minValue + " 的整数");
    }

    private static String requireId(Object raw, String field) {
        if (!(raw instanceof String value) || containsControlChar(value)) {
            throw invalidParam(field + " 必须是 1–128 个字符的字符串");
        }
        String trimmed = value.trim();
        if (trimmed.isEmpty() || trimmed.length() > 128) {
            throw invalidParam(field + " 必须是 1–128 个字符的字符串");
        }
        return trimmed;
    }

    private static CommunityApiException invalidParam(String message) {
        return new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", message);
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
