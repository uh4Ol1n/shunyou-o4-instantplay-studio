// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.model;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;
import java.util.Objects;

/**
 * 决赛延展 B 包数据契约模型：奖励台账、穿搭广场、邀请裂变与剩余次数查询（扁平 JSON）。
 */
public final class CommunityModels {

    private CommunityModels() {
    }

    public record BonusEntry(
            String activityId,
            String userId,
            int bonus,
            String updatedAt
    ) {
    }

    public record BonusGrant(
            String kind,
            String key,
            String activityId,
            String userId,
            int delta,
            String createdAt
    ) {
    }

    public record RewardLedgerStore(
            List<BonusEntry> entries,
            List<BonusGrant> grants
    ) {
        public RewardLedgerStore {
            entries = copyNonNullList(entries);
            grants = copyNonNullList(grants);
        }
    }

    public record PlazaPost(
            String postId,
            String userId,
            String nickname,
            String gender,
            String topId,
            String bottomId,
            String styleTitle,
            String comment,
            String previewImageUrl,
            double origTotalUsd,
            double promoTotalUsd,
            String guessGrade,
            String guessTitle,
            String guessTitleRarity,
            String hiddenSetId,
            String createdAt,
            int likes,
            List<String> likedByUserIds
    ) {
        public PlazaPost {
            likedByUserIds = copyNonNullList(likedByUserIds);
        }
    }

    public record PlazaMetaStore(
            int nextSequence,
            List<PlazaPost> posts
    ) {
        public PlazaMetaStore {
            if (nextSequence < 101) {
                nextSequence = 101;
            }
            posts = copyNonNullList(posts);
        }
    }

    public record PostView(
            String postId,
            String userId,
            String nickname,
            String gender,
            String topId,
            String bottomId,
            String styleTitle,
            String comment,
            String previewImageUrl,
            double origTotalUsd,
            double promoTotalUsd,
            String guessGrade,
            String guessTitle,
            String guessTitleRarity,
            String hiddenSetId,
            String createdAt,
            int likes,
            List<String> likedByUserIds,
            double savedUsd,
            int rank,
            String rankTitle,
            @JsonProperty("likedByMe") boolean likedByMe,
            @JsonProperty("isHiddenSet") boolean isHiddenSet
    ) {
        public PostView {
            likedByUserIds = copyNonNullList(likedByUserIds);
        }
    }

    public record PlazaPostsResponse(
            List<PostView> posts,
            int total,
            String sort,
            String gender
    ) {
        public PlazaPostsResponse {
            posts = copyNonNullList(posts);
        }
    }

    public record CreatePostResponse(
            PostView post,
            int rank,
            double beatPercent,
            List<String> badges,
            boolean firstPostBonusGranted,
            int bonusDelta,
            Integer authorRemainingChances
    ) {
        public CreatePostResponse {
            badges = copyNonNullList(badges);
        }
    }

    public record LikeResponse(
            String postId,
            int likes,
            boolean liked,
            int rank,
            boolean authorBonusTriggered,
            int authorBonusDelta
    ) {
    }

    public record MyCard(
            int rank,
            double beatPercent,
            String title,
            Integer nextGapLikes,
            int totalPosts
    ) {
    }

    public record LeaderboardResponse(
            List<PostView> hotTop10,
            List<PostView> savingsTop10,
            MyCard myCard
    ) {
        public LeaderboardResponse {
            hotTop10 = copyNonNullList(hotTop10);
            savingsTop10 = copyNonNullList(savingsTop10);
        }
    }

    public record ReferralClaimResponse(
            boolean granted,
            String reason,
            int inviterBonusTotal,
            int inviterRemainingChances
    ) {
    }

    public record RewardsChancesResponse(
            String userId,
            String activityId,
            int perUserDraws,
            int bonusDraws,
            int effectiveLimit,
            int drawsUsed,
            int remainingChances
    ) {
    }

    private static <T> List<T> copyNonNullList(List<T> source) {
        if (source == null || source.isEmpty()) {
            return List.of();
        }
        return source.stream().filter(Objects::nonNull).toList();
    }
}
