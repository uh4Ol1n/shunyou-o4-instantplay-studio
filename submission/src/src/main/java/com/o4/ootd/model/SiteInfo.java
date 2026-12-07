// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.model;

import java.util.List;

/**
 * 对应官方 03_样例数据/sites.csv 的跨境站点配置模型。
 */
public record SiteInfo(
        String region,
        String nameZh,
        String currency,
        String mainLocale,
        List<String> locales,
        String defaultTimezone,
        boolean multiTimezone,
        List<String> aliases
) {
}
