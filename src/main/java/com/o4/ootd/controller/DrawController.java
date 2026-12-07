// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.controller;

import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.engine.ActivityRuntime.DrawOutcome;
import com.o4.ootd.service.ActivityManagerService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.json.JsonParser;
import org.springframework.boot.json.JsonParserFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 官方统一发奖与压测接口（严格遵循《执行与评分协议 V1.3》，返回扁平 JSON，不包外层 data）。
 */
@RestController
@RequestMapping("/api")
public class DrawController {

    private static final int MAX_USER_ID_LEN = 128;
    private final ActivityManagerService activityManager;
    private final JsonParser jsonParser = JsonParserFactory.getJsonParser();

    @Value("${o4.reset-token:}")
    private String resetToken;

    public DrawController(ActivityManagerService activityManager) {
        this.activityManager = activityManager;
    }

    @PostMapping(value = "/draw", consumes = MediaType.ALL_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> draw(@RequestBody(required = false) String rawBody) {
        Map<String, Object> body;
        try {
            if (rawBody == null || rawBody.isBlank()) {
                return badRequest("请求体不能为空");
            }
            body = jsonParser.parseMap(rawBody);
        } catch (Exception e) {
            return badRequest("请求体必须是合法 JSON 对象");
        }

        Object rawUid = body.get("user_id");
        if (!(rawUid instanceof String uid) || uid.isEmpty() || uid.length() > MAX_USER_ID_LEN) {
            return badRequest("user_id 必须是 1–128 个字符的字符串");
        }

        ActivityRuntime runtime = activityManager.getActiveRuntime();
        if (runtime == null) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(errorBody("no_active_activity", "当前没有运行中的活动"));
        }

        DrawOutcome outcome = runtime.draw(uid);
        return ResponseEntity.status(outcome.httpStatus()).body(outcome.body());
    }

    @GetMapping(value = "/stats", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> stats() {
        ActivityRuntime runtime = activityManager.getActiveRuntime();
        if (runtime == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(errorBody("no_active_activity", "当前没有运行中的活动"));
        }
        return ResponseEntity.ok(runtime.stats());
    }

    @PostMapping(value = "/reset", consumes = MediaType.ALL_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> reset(
            @RequestHeader(value = "X-Reset-Token", required = false) String incomingToken,
            @RequestBody(required = false) String rawBody) {
        if (resetToken != null && !resetToken.isEmpty() && !resetToken.equals(incomingToken)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(errorBody("unauthorized", "X-Reset-Token 无效"));
        }

        Map<String, Object> body;
        try {
            if (rawBody == null || rawBody.isBlank()) {
                return badRequest("请求体不能为空");
            }
            body = jsonParser.parseMap(rawBody);
        } catch (Exception e) {
            return badRequest("请求体必须是合法 JSON 对象");
        }

        try {
            ActivityRuntime runtime = activityManager.resetFromRawMap(body);
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("ok", true);
            res.put("status", "reset_ok");
            res.put("activity_id", runtime.getConfig().activity_id());
            return ResponseEntity.ok(res);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(errorBody("invalid_config", e.getMessage()));
        }
    }

    private static ResponseEntity<Map<String, Object>> badRequest(String message) {
        return ResponseEntity.badRequest().body(errorBody("bad_request", message));
    }

    private static Map<String, Object> errorBody(String error, String message) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("error", error);
        map.put("message", message);
        return map;
    }
}
