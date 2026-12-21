// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).
package com.o4.ootd.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * 静态资源禁缓存：jar 交付形态下包内条目 Last-Modified 为 zip epoch（1980），
 * 无 Cache-Control 时浏览器启发式缓存可达数年，导致更新后旧页面长期滞留。
 * 此处对静态映射显式 no-store，保证每次请求取最新盘面（本地演示无带宽顾虑）。
 * 不改动 application.yml（冻结），仅加性覆盖默认静态映射的缓存策略。
 */
@Configuration
public class StaticResourceCacheConfig implements WebMvcConfigurer {

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/")
                .setCacheControl(CacheControl.noStore());
    }
}