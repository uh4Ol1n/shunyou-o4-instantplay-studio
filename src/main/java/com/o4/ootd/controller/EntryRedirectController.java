// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * 入口重定向控制器：根路径落地商城并原样保留 query（/index.html 仍直达商家面板，不受影响）。
 */
@Controller
public class EntryRedirectController {

    @GetMapping("/")
    public String redirectToMall(HttpServletRequest request) {
        String query = request.getQueryString();
        return "redirect:/mall.html" + (query != null ? "?" + query : "");
    }
}
