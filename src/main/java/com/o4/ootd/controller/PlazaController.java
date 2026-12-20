// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.controller;

import com.o4.ootd.model.CommunityModels.CreatePostResponse;
import com.o4.ootd.model.CommunityModels.LeaderboardResponse;
import com.o4.ootd.model.CommunityModels.LikeResponse;
import com.o4.ootd.model.CommunityModels.PlazaPostsResponse;
import com.o4.ootd.service.PlazaService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * 穿搭广场接口控制器：双榜列表、投稿发布、幂等点赞与排行榜名片（统一扁平 JSON）。
 */
@RestController
@RequestMapping("/api/plaza")
public class PlazaController {

    private final PlazaService plazaService;

    public PlazaController(PlazaService plazaService) {
        this.plazaService = plazaService;
    }

    @GetMapping("/posts")
    public ResponseEntity<PlazaPostsResponse> listPosts(
            @RequestParam(value = "sort", required = false) String sort,
            @RequestParam(value = "gender", required = false) String gender,
            @RequestParam(value = "userId", required = false) String userId) {
        return ResponseEntity.ok(plazaService.listPosts(sort, gender, userId));
    }

    @PostMapping(value = "/posts", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<CreatePostResponse> createPost(
            @RequestBody(required = false) Map<String, Object> body) {
        return ResponseEntity.ok(plazaService.createPost(body));
    }

    @PostMapping(value = "/posts/{postId}/like", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<LikeResponse> likePost(
            @PathVariable("postId") String postId,
            @RequestBody(required = false) Map<String, Object> body) {
        return ResponseEntity.ok(plazaService.likePost(postId, body));
    }

    @GetMapping("/leaderboard")
    public ResponseEntity<LeaderboardResponse> leaderboard(
            @RequestParam(value = "userId", required = false) String userId) {
        return ResponseEntity.ok(plazaService.leaderboard(userId));
    }
}
