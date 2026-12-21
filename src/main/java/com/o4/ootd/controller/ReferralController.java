// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.controller;

import com.o4.ootd.model.CommunityModels.ReferralClaimResponse;
import com.o4.ootd.service.ReferralService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * 邀请裂变接口控制器：幂等领取邀请奖励并返回邀请人最新加赠次数。
 */
@RestController
@RequestMapping("/api/referral")
public class ReferralController {

    private final ReferralService referralService;

    public ReferralController(ReferralService referralService) {
        this.referralService = referralService;
    }

    @PostMapping(value = "/claim", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ReferralClaimResponse> claim(
            @RequestBody(required = false) Map<String, Object> body) {
        return ResponseEntity.ok(referralService.claim(body));
    }

    @PostMapping(value = "/share-bonus", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ReferralClaimResponse> claimShareBonus(
            @RequestBody(required = false) Map<String, Object> body) {
        return ResponseEntity.ok(referralService.claimFirstShare(body));
    }
}
