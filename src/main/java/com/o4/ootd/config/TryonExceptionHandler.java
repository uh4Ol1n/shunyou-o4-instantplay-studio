// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.config;

import com.o4.ootd.controller.TryonController;
import com.o4.ootd.model.TryonModels.TryonErrorResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

/**
 * Tryon 模块双层隔离异常处理器：
 * 1. 外层无 selector Advice 仅拦截 Tryon 专用异常及容器级 Multipart 超限异常（发生于 getHandler 之前）；
 * 2. 内部静态 Advice 限定 TryonController，拦截常见 MVC 参数绑定异常，确保对 DrawController / ActivityController 零干扰。
 */
@RestControllerAdvice
public class TryonExceptionHandler {

    public static class TryonApiException extends RuntimeException {
        private final HttpStatus status;
        private final String code;

        public TryonApiException(HttpStatus status, String code, String message) {
            super(message);
            this.status = status == null ? HttpStatus.BAD_REQUEST : status;
            this.code = (code == null || code.isBlank()) ? "TRYON_ERROR" : code;
        }

        public HttpStatus getStatus() {
            return status;
        }

        public String getCode() {
            return code;
        }
    }

    public static class TryonValidationException extends TryonApiException {
        public TryonValidationException(String code, String message) {
            super(HttpStatus.BAD_REQUEST, code, message);
        }

        public TryonValidationException(HttpStatus status, String code, String message) {
            super(status, code, message);
        }
    }

    public static class TryonWorkerException extends TryonApiException {
        private final int workerStatusCode;

        public TryonWorkerException(int workerStatusCode, HttpStatus status, String code, String message) {
            super(status, code, message);
            this.workerStatusCode = workerStatusCode;
        }

        public int getWorkerStatusCode() {
            return workerStatusCode;
        }
    }

    @ExceptionHandler(TryonApiException.class)
    public ResponseEntity<TryonErrorResponse> handleTryonApiException(TryonApiException ex) {
        return ResponseEntity.status(ex.getStatus())
                .body(new TryonErrorResponse(ex.getCode(), ex.getMessage()));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<TryonErrorResponse> handleMaxUploadSizeExceeded(MaxUploadSizeExceededException ex) {
        return ResponseEntity.status(HttpStatus.CONTENT_TOO_LARGE)
                .body(new TryonErrorResponse("FILE_TOO_LARGE", "上传文件大小超过 6MB 限制"));
    }

    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<TryonErrorResponse> handleMultipartException(MultipartException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(new TryonErrorResponse("INVALID_MULTIPART", "无效的 multipart 上传请求"));
    }

    @Order(Ordered.HIGHEST_PRECEDENCE)
    @RestControllerAdvice(assignableTypes = TryonController.class)
    public static class TryonControllerMvcExceptionHandler {

        @ExceptionHandler(MissingServletRequestPartException.class)
        public ResponseEntity<TryonErrorResponse> handleMissingPart(MissingServletRequestPartException ex) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(new TryonErrorResponse("INVALID_PARAM", "缺少必填上传字段: " + ex.getRequestPartName()));
        }

        @ExceptionHandler(MissingServletRequestParameterException.class)
        public ResponseEntity<TryonErrorResponse> handleMissingParam(MissingServletRequestParameterException ex) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(new TryonErrorResponse("INVALID_PARAM", "缺少必填请求参数: " + ex.getParameterName()));
        }

        @ExceptionHandler(MethodArgumentTypeMismatchException.class)
        public ResponseEntity<TryonErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(new TryonErrorResponse("INVALID_PARAM", "请求参数格式非法: " + ex.getName()));
        }
    }
}
