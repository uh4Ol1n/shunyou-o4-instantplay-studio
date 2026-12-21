// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Set;

/**
 * 允许本地静态调试或队友独立打开 HTML 时跨域访问本地接口与运行期静态试衣资源。
 */
@Configuration
public class WebCorsConfig implements WebMvcConfigurer {

    private static final Set<String> ALLOWED_IMAGE_EXTENSIONS = Set.of(".webp", ".png", ".jpg", ".jpeg");

    @Value("${tryon.storage.root:runtime-data/tryon}")
    private String storageRoot;

    @Value("${o4.runtime.cart-root:runtime-data/cart}")
    private String cartRoot;

    @Value("${o4.runtime.plaza-root:runtime-data/plaza}")
    private String plazaRoot;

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
        registerRuntimeAssetMapping(registry, "/runtime-assets/tryon/**", storageRoot, "runtime-data/tryon", false);
        registerRuntimeAssetMapping(registry, "/runtime-assets/cart/**", cartRoot, "runtime-data/cart", true);
        registerRuntimeAssetMapping(registry, "/runtime-assets/plaza/**", plazaRoot, "runtime-data/plaza", true);
    }

    private static void registerRuntimeAssetMapping(
            ResourceHandlerRegistry registry,
            String urlPattern,
            String configuredRoot,
            String defaultRoot,
            boolean imageOnly) {
        String effectiveRoot = (configuredRoot == null || configuredRoot.isBlank())
                ? defaultRoot
                : configuredRoot.trim();
        Path rootAbs = Path.of(effectiveRoot).toAbsolutePath().normalize();
        String location = rootAbs.toUri().toString();
        if (!location.endsWith("/")) {
            location = location + "/";
        }
        registry.addResourceHandler(urlPattern)
                .addResourceLocations(location)
                .setCacheControl(CacheControl.noCache().mustRevalidate())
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
                        if (!realResource.startsWith(realRoot) || realResource.equals(realRoot)) {
                            return false;
                        }
                        if (!imageOnly) {
                            return true;
                        }
                        Path fileName = realResource.getFileName();
                        if (fileName == null) {
                            return false;
                        }
                        String lowerName = fileName.toString().toLowerCase(Locale.ROOT);
                        for (String ext : ALLOWED_IMAGE_EXTENSIONS) {
                            if (lowerName.endsWith(ext)) {
                                return true;
                            }
                        }
                        return false;
                    }
                });
    }
}
