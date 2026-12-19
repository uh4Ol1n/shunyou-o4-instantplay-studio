// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.model;

import org.springframework.http.HttpStatus;

/**
 * 社区/购物车/搭配分析等延展模块统一业务异常（扁平 {"code","message"} 响应），
 * 供后续广场与裂变模块复用。
 */
public class CommunityApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public CommunityApiException(HttpStatus status, String code, String message) {
        super(message == null ? "" : message);
        this.status = status == null ? HttpStatus.BAD_REQUEST : status;
        this.code = (code == null || code.isBlank()) ? "COMMUNITY_ERROR" : code;
    }

    public CommunityApiException(String code, String message) {
        this(HttpStatus.BAD_REQUEST, code, message);
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }
}
