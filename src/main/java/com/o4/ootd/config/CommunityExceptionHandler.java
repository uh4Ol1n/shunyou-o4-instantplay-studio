// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.config;

import com.o4.ootd.model.CommunityApiException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;

/**
 * 延展模块统一异常处理器：仅拦截 CommunityApiException 并输出扁平 {"code","message"}，
 * 不限定 Controller 且优先级最低，对 DrawController / ActivityController / TryonController 零干扰。
 */
@RestControllerAdvice
@Order(Ordered.LOWEST_PRECEDENCE)
public class CommunityExceptionHandler {

    @ExceptionHandler(CommunityApiException.class)
    public ResponseEntity<Map<String, String>> handleCommunityApiException(CommunityApiException ex) {
        String message = ex.getMessage() == null ? "" : ex.getMessage();
        return ResponseEntity.status(ex.getStatus())
                .body(Map.of("code", ex.getCode(), "message", message));
    }
}
