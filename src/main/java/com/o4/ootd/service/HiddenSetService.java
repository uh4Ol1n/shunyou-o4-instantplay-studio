// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.model.TryonModels.AnalysisOverride;
import com.o4.ootd.model.TryonModels.HiddenSetRule;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;

/**
 * 隐藏羁绊套装规则服务：管理 tryon.storage.root/hidden-sets.json 的种子初始化、
 * 损坏备份自愈、修改时间热加载与占位图生成。
 */
@Service
public class HiddenSetService {

    private static final Logger log = LoggerFactory.getLogger(HiddenSetService.class);

    private static final String CONFIG_FILENAME = "hidden-sets.json";
    private static final String RUNTIME_TRYON_PREFIX = "/runtime-assets/tryon/";

    private final Path storageRoot;
    private final Path configFile;
    private final TryonPathValidator pathValidator;
    private final ObjectMapper objectMapper;
    private final ReentrantLock lock = new ReentrantLock();

    private volatile List<HiddenSetRule> rules = List.of();
    private FileTime lastLoadedMtime;
    private boolean initialized = false;

    @Autowired
    public HiddenSetService(
            @Value("${tryon.storage.root:runtime-data/tryon}") String storageRootConfig,
            TryonPathValidator pathValidator,
            ObjectMapper objectMapper) {
        String rootText = (storageRootConfig == null || storageRootConfig.isBlank())
                ? "runtime-data/tryon"
                : storageRootConfig.trim();
        this.storageRoot = Path.of(rootText).toAbsolutePath().normalize();
        this.pathValidator = pathValidator;
        this.objectMapper = objectMapper;
        this.configFile = pathValidator.resolveSafePath(this.storageRoot, CONFIG_FILENAME);
    }

    @PostConstruct
    public void init() {
        lock.lock();
        try {
            ensureInitializedLocked();
        } finally {
            lock.unlock();
        }
    }

    /**
     * 返回指定性别的不可变隐藏羁绊规则列表（每次调用前按 lastModifiedTime 热加载）。
     */
    public List<HiddenSetRule> listForGender(String gender) {
        refreshIfNeeded();
        if (gender == null) {
            return List.of();
        }
        String normalized = gender.trim().toLowerCase(Locale.ROOT);
        if (!"female".equals(normalized) && !"male".equals(normalized)) {
            return List.of();
        }
        List<HiddenSetRule> snapshot = this.rules;
        return snapshot.stream()
                .filter(rule -> rule.gender() != null && normalized.equals(rule.gender().trim().toLowerCase(Locale.ROOT)))
                .toList();
    }

    /**
     * 仅允许内置商品 ID 精确匹配规则，自定义上传品（U 前缀 / CI 前缀）绝不触发隐藏羁绊。
     */
    public Optional<HiddenSetRule> matchRule(String gender, String topId, String bottomId) {
        if (gender == null || topId == null || bottomId == null) {
            return Optional.empty();
        }
        String normalizedGender = gender.trim().toLowerCase(Locale.ROOT);
        String normalizedTop = topId.trim();
        String normalizedBottom = bottomId.trim();
        if ("NONE".equals(normalizedTop) || "NONE".equals(normalizedBottom)) {
            return Optional.empty();
        }
        if (isCustomItemId(normalizedTop) || isCustomItemId(normalizedBottom)) {
            return Optional.empty();
        }
        for (HiddenSetRule rule : listForGender(normalizedGender)) {
            if (normalizedTop.equals(rule.requiredTopId()) && normalizedBottom.equals(rule.requiredBottomId())) {
                return Optional.of(rule);
            }
        }
        return Optional.empty();
    }

    private static boolean isCustomItemId(String itemId) {
        return itemId.startsWith("U") || itemId.startsWith("CI");
    }

    private void refreshIfNeeded() {
        lock.lock();
        try {
            ensureInitializedLocked();
            refreshFromDiskLocked();
        } finally {
            lock.unlock();
        }
    }

    private void ensureInitializedLocked() {
        if (initialized) {
            return;
        }
        try {
            Files.createDirectories(storageRoot);
        } catch (IOException e) {
            log.error("创建 tryon 存储目录失败: {}", storageRoot, e);
            this.rules = seedRules();
            return;
        }
        if (!Files.isRegularFile(configFile)) {
            writeSeedSafelyLocked();
        } else {
            try {
                List<HiddenSetRule> parsed = parseRulesFromFile();
                this.rules = parsed;
                this.lastLoadedMtime = readMtimeOrNull();
            } catch (Exception e) {
                log.warn("检测到 hidden-sets.json 损坏或无效（{}），执行自愈: {}", e.getMessage(), configFile);
                backupCorruptConfigLocked();
                writeSeedSafelyLocked();
            }
        }
        ensurePlaceholdersLocked(this.rules);
        initialized = true;
    }

    private void writeSeedSafelyLocked() {
        try {
            String json = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(seedRules());
            atomicWriteBytes(configFile, json.getBytes(StandardCharsets.UTF_8));
            this.rules = seedRules();
            this.lastLoadedMtime = readMtimeOrNull();
        } catch (Exception e) {
            log.error("写入 hidden-sets.json 种子失败: {}", e.getMessage(), e);
            this.rules = seedRules();
            this.lastLoadedMtime = null;
        }
    }

    private void refreshFromDiskLocked() {
        if (!Files.isRegularFile(configFile)) {
            log.warn("hidden-sets.json 不存在，重建种子配置: {}", configFile);
            writeSeedSafelyLocked();
            return;
        }
        FileTime currentMtime;
        try {
            currentMtime = Files.getLastModifiedTime(configFile);
        } catch (IOException e) {
            log.warn("读取 hidden-sets.json 修改时间失败，沿用当前规则: {}", e.getMessage());
            return;
        }
        if (lastLoadedMtime != null && lastLoadedMtime.equals(currentMtime)) {
            return;
        }
        try {
            List<HiddenSetRule> parsed = parseRulesFromFile();
            this.rules = parsed;
            this.lastLoadedMtime = currentMtime;
            log.info("已热加载 hidden-sets.json，共 {} 条隐藏羁绊规则", parsed.size());
        } catch (Exception e) {
            // 记录已尝试的 mtime，避免同一损坏文件反复刷日志；文件修复后 mtime 变化会再次重载
            this.lastLoadedMtime = currentMtime;
            log.warn("热加载 hidden-sets.json 失败，保留旧规则: {}", e.getMessage());
        }
    }

    private List<HiddenSetRule> parseRulesFromFile() throws IOException {
        String json = Files.readString(configFile, StandardCharsets.UTF_8);
        if (json == null || json.isBlank()) {
            throw new IOException("hidden-sets.json 内容为空白");
        }
        HiddenSetRule[] parsed = objectMapper.readValue(json, HiddenSetRule[].class);
        if (parsed == null) {
            throw new IOException("hidden-sets.json 反序列化结果为 null");
        }
        List<HiddenSetRule> result = new ArrayList<>(parsed.length);
        for (HiddenSetRule rule : parsed) {
            if (rule == null) {
                continue;
            }
            validateRule(rule);
            result.add(rule);
        }
        return List.copyOf(result);
    }

    private static void validateRule(HiddenSetRule rule) {
        if (rule.setId() == null || rule.setId().isBlank()) {
            throw new IllegalArgumentException("隐藏羁绊规则缺少 setId");
        }
        if (rule.requiredTopId() == null || rule.requiredTopId().isBlank()
                || rule.requiredBottomId() == null || rule.requiredBottomId().isBlank()) {
            throw new IllegalArgumentException("隐藏羁绊规则缺少必选上下装 ID: " + rule.setId());
        }
        String gender = rule.gender() == null ? "" : rule.gender().trim().toLowerCase(Locale.ROOT);
        if (!"female".equals(gender) && !"male".equals(gender)) {
            throw new IllegalArgumentException("隐藏羁绊规则 gender 非法: " + rule.setId());
        }
    }

    private void ensurePlaceholdersLocked(List<HiddenSetRule> currentRules) {
        if (currentRules == null || currentRules.isEmpty()) {
            return;
        }
        for (HiddenSetRule rule : currentRules) {
            try {
                String url = rule.transformImageUrl();
                if (url == null || !url.startsWith(RUNTIME_TRYON_PREFIX)) {
                    continue;
                }
                String relative = url.substring(RUNTIME_TRYON_PREFIX.length());
                if (relative.isBlank()) {
                    continue;
                }
                String[] segments = relative.split("/");
                Path target = pathValidator.resolveSafePath(storageRoot, segments);
                if (Files.isRegularFile(target) && Files.size(target) > 0L) {
                    // 已存在（含轨道 1 真图同名覆盖）则不覆盖
                    continue;
                }
                String gender = rule.gender() == null ? "" : rule.gender().trim().toLowerCase(Locale.ROOT);
                String classpathDir = "male".equals(gender) ? "assets/tryon-male" : "assets/tryon";
                String targetFilename = target.getFileName().toString();
                // 优先使用随包分发的正式专属变身图（如 assets/tryon/HIDDEN_COS.webp），缺失时再回退到组合图占位
                String officialLocation = "static/" + classpathDir + "/" + targetFilename;
                ClassPathResource resource = new ClassPathResource(officialLocation);
                String sourceLocation = officialLocation;
                if (!resource.exists()) {
                    sourceLocation = "static/" + classpathDir + "/"
                            + rule.requiredTopId() + "_" + rule.requiredBottomId() + ".webp";
                    resource = new ClassPathResource(sourceLocation);
                }
                if (!resource.exists()) {
                    log.warn("隐藏羁绊占位图源资源不存在，跳过复制: {} (setId={})", sourceLocation, rule.setId());
                    continue;
                }
                byte[] bytes;
                try (InputStream in = resource.getInputStream()) {
                    bytes = in.readAllBytes();
                }
                if (bytes.length == 0) {
                    continue;
                }
                atomicWriteBytes(target, bytes);
                log.info("已生成隐藏羁绊占位图: {} (setId={})", target, rule.setId());
            } catch (Exception e) {
                log.warn("生成隐藏羁绊占位图失败 (setId={}): {}", rule.setId(), e.getMessage());
            }
        }
    }

    private void backupCorruptConfigLocked() {
        if (!Files.exists(configFile)) {
            return;
        }
        long epochMillis = System.currentTimeMillis();
        Path backup = configFile.resolveSibling(CONFIG_FILENAME + ".corrupt." + epochMillis);
        int suffix = 1;
        while (Files.exists(backup)) {
            backup = configFile.resolveSibling(CONFIG_FILENAME + ".corrupt." + epochMillis + "." + suffix);
            suffix++;
        }
        try {
            try {
                Files.move(configFile, backup, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(configFile, backup, StandardCopyOption.REPLACE_EXISTING);
            }
            log.warn("已备份损坏的 hidden-sets.json 至: {}", backup);
        } catch (IOException e) {
            log.warn("备份损坏的 hidden-sets.json 失败 ({}): {}", backup, e.getMessage());
        }
    }

    private FileTime readMtimeOrNull() {
        try {
            return Files.exists(configFile) ? Files.getLastModifiedTime(configFile) : null;
        } catch (IOException e) {
            return null;
        }
    }

    private static void atomicWriteBytes(Path target, byte[] bytes) throws IOException {
        Path parent = target.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        Path tmp = target.resolveSibling("." + target.getFileName().toString() + ".tmp." + shortUuid());
        try {
            Files.write(tmp, bytes);
            try {
                Files.move(tmp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
            }
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    private static String shortUuid() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    private static List<HiddenSetRule> seedRules() {
        return List.of(
                new HiddenSetRule(
                        "HS_MALE_STAGE",
                        "male",
                        "C018",
                        "M002",
                        List.of("背带款", "黑长裤"),
                        "/runtime-assets/tryon/male/HIDDEN_STAGE.webp",
                        "练习生舞台羁绊 · 全能偶像模式",
                        "蓬松微卷中分黑发",
                        "复古厚底高帮球鞋",
                        "舞台定点侧身微倾 Pose",
                        new AnalysisOverride(
                                "🌟 隐藏限定 · 舞台王牌",
                                List.of("背带裤与修身黑长裤触发隐藏羁绊，造型师自动为您换上舞台发型、厚底鞋与招牌定点 Pose！")
                        ),
                        "✨ 隐藏限定",
                        true
                ),
                new HiddenSetRule(
                        "HS_FEMALE_COS",
                        "female",
                        "C091",
                        "C101",
                        List.of("雾蓝胸衣", "六层蓬蓬裙"),
                        "/runtime-assets/tryon/female/HIDDEN_COS.webp",
                        "雾蓝珍珠羁绊 · 瓷偶茶会模式",
                        "雾蓝蕾丝蝴蝶结珍珠发箍黑长直",
                        "白蕾丝短袜配雾蓝交叉绑带玛丽珍鞋",
                        "双手轻提六层蓬蓬裙摆茶会 Pose",
                        new AnalysisOverride(
                                "🌟 隐藏限定 · 雾蓝瓷偶",
                                List.of("雾蓝珍珠蕾丝胸衣与六层蕾丝蓬蓬裙触发隐藏羁绊，造型师为您换上瓷偶茶会发型、玛丽珍鞋与轻旋 Pose！")
                        ),
                        "✨ 隐藏限定",
                        false
                ),
                new HiddenSetRule(
                        "HS_FEMALE_HERON",
                        "female",
                        "C111",
                        "C121",
                        List.of("交领披帛", "藏青流苏裙"),
                        "/runtime-assets/tryon/female/HIDDEN_HERON.webp",
                        "霜雪白鹭 · 绯樱雅舞",
                        "银白高马尾配樱粉绳结发饰",
                        "纯白足袋配冰蓝系带浅木底履",
                        "素袖垂立清雅雅舞定格 Pose",
                        new AnalysisOverride(
                                "🌟 隐藏限定 · 霜雪白鹭",
                                List.of("月白交领冰蓝披帛与藏青樱粉流苏长裙触发隐藏羁绊，造型师为您换上银白高马尾、浅木底履与清雅雅舞 Pose！")
                        ),
                        "✨ 隐藏限定",
                        false
                ),
                new HiddenSetRule(
                        "HS_FEMALE_LETTER",
                        "female",
                        "C112",
                        "C122",
                        List.of("冰蓝金边马甲", "云纹荷叶裙"),
                        "/runtime-assets/tryon/female/HIDDEN_LETTER.webp",
                        "花时来信 · 晴樱漫旅",
                        "银白双麻花辫配樱粉丝带草帽",
                        "纯白连裤袜配复古深棕系带短靴",
                        "轻扶云纹荷叶裙摆晴旅定格 Pose",
                        new AnalysisOverride(
                                "🌟 隐藏限定 · 花时来信",
                                List.of("冰蓝金边樱粉结马甲与云纹荷叶半裙触发隐藏羁绊，造型师为您换上樱粉草帽银发双辫、复古系带短靴与晴旅 Pose！")
                        ),
                        "✨ 隐藏限定",
                        false
                )
        );
    }
}
