// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.model;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;

/**
 * 统一响应包装结构（用于 /api/ai/**、/api/activities/**、/api/logs/** 等运营与前端接口）。
 * 注意：官方压测接口 /api/draw、/api/stats、/api/reset 严格按协议返回扁平 JSON，不使用此包装。
 */
public record ApiResponse<T>(
        int code,
        String message,
        T data,
        String timestamp
) {
    private static final DateTimeFormatter ISO_FMT = DateTimeFormatter.ISO_OFFSET_DATE_TIME;

    public static <T> ApiResponse<T> ok(T data) {
        return new ApiResponse<>(0, "ok", data, nowIso());
    }

    public static <T> ApiResponse<T> fail(int code, String message) {
        return new ApiResponse<>(code, message, null, nowIso());
    }

    public static <T> ApiResponse<T> fail(int code, String message, T data) {
        return new ApiResponse<>(code, message, data, nowIso());
    }

    private static String nowIso() {
        return OffsetDateTime.now(ZoneOffset.ofHours(8)).withNano(0).format(ISO_FMT);
    }
}
