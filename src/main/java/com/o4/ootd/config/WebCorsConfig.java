// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * 允许本地静态调试或队友独立打开 HTML 时跨域访问本地接口与运行期静态试衣资源。
 */
@Configuration
public class WebCorsConfig implements WebMvcConfigurer {

    @Value("${tryon.storage.root:runtime-data/tryon}")
    private String storageRoot;

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOriginPatterns("*")
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("*");
        registry.addMapping("/runtime-assets/**")
                .allowedOriginPatterns("*")
                .allowedMethods("GET", "HEAD", "OPTIONS")
                .allowedHeaders("*");
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        String effectiveRoot = (storageRoot == null || storageRoot.isBlank())
                ? "runtime-data/tryon"
                : storageRoot.trim();
        Path rootAbs = Path.of(effectiveRoot).toAbsolutePath().normalize();
        String location = rootAbs.toUri().toString();
        if (!location.endsWith("/")) {
            location = location + "/";
        }
        registry.addResourceHandler("/runtime-assets/tryon/**")
                .addResourceLocations(location)
                .resourceChain(false)
                .addResolver(new PathResourceResolver() {
                    @Override
                    protected boolean checkResource(Resource resource, Resource locationResource) throws IOException {
                        if (!super.checkResource(resource, locationResource)) {
                            return false;
                        }
                        if (!Files.exists(rootAbs) || !resource.isFile()) {
                            return false;
                        }
                        Path realRoot = rootAbs.toRealPath();
                        Path realResource = resource.getFile().toPath().toRealPath();
                        return realResource.startsWith(realRoot) && !realResource.equals(realRoot);
                    }
                });
    }
}
