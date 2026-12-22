// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.config.TryonExceptionHandler.TryonApiException;
import com.o4.ootd.config.TryonExceptionHandler.TryonValidationException;
import com.o4.ootd.model.CatalogItem;
import com.o4.ootd.model.TryonModels.CustomItemMeta;
import com.o4.ootd.model.TryonModels.HiddenSetRule;
import com.o4.ootd.model.TryonModels.TryonCustomItemView;
import com.o4.ootd.model.TryonModels.TryonDeleteResponse;
import com.o4.ootd.model.TryonModels.TryonHealthResponse;
import com.o4.ootd.model.TryonModels.TryonItemUploadResponse;
import com.o4.ootd.model.TryonModels.TryonTaskStatus;
import com.o4.ootd.model.TryonModels.TryonTaskView;
import com.o4.ootd.model.TryonModels.TryonWardrobeItem;
import com.o4.ootd.model.TryonModels.TryonWardrobeResponse;
import com.o4.ootd.model.TryonModels.ValidatedImage;
import com.o4.ootd.model.TryonModels.ValidatedPrice;
import com.o4.ootd.model.TryonModels.WardrobeMetaStore;
import com.o4.ootd.model.TryonModels.WorkerGenerateResult;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * 动态试衣衣橱服务：管理内置 16+16 资产、自定义新品上传配额、
 * 单线程串行两阶段异步推理队列、wardrobe-meta.json 原子持久化与启动自愈、
 * 以及 DELETE 任务取消与防回写竞态清理。
 */
@Service
public class TryonWardrobeService {

    private static final Logger log = LoggerFactory.getLogger(TryonWardrobeService.class);

    private static final int INITIAL_SEQUENCE = 101;
    private static final String WARDROBE_META_FILENAME = "wardrobe-meta.json";
    private static final String RUNTIME_ASSET_PREFIX = "/runtime-assets/tryon/";
    private static final Pattern CUSTOM_SEQ_PATTERN = Pattern.compile("^U(\\d+)$");

    private static final List<String> FEMALE_BUILTIN_TOPS = List.of(
            "C004", "C008", "C003", "C071", "C072", "C073", "C074", "C075", "C091", "C111", "C112");
    private static final List<String> FEMALE_BUILTIN_BOTTOMS = List.of(
            "C002", "C006", "C062", "C081", "C082", "C083", "C084", "C085", "C101", "C121", "C122");
    private static final List<String> MALE_BUILTIN_TOPS = List.of("C013", "C014", "C018");
    private static final List<String> MALE_BUILTIN_BOTTOMS = List.of("M002", "C012", "C016");

    private final Path storageRoot;
    private final int maxCustomItemsPerGender;
    private final DataCatalogService dataCatalogService;
    private final TryonPathValidator pathValidator;
    private final TryonWorkerClient tryonWorkerClient;
    private final ObjectMapper objectMapper;
    private final HiddenSetService hiddenSetService;

    @Autowired(required = false)
    private SeedreamTryonClient seedreamTryonClient;

    @Autowired(required = false)
    private TryonCutoutService tryonCutoutService;

    @Autowired(required = false)
    private ObjectProvider<CartService> cartServiceProvider;

    private final ReentrantLock stateLock = new ReentrantLock();
    private final ExecutorService serialExecutor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "tryon-serial-worker");
        thread.setDaemon(true);
        return thread;
    });
    private final ExecutorService quickMatrixExecutor = Executors.newFixedThreadPool(6, runnable -> {
        Thread thread = new Thread(runnable, "tryon-seedream-pool");
        thread.setDaemon(true);
        return thread;
    });

    private final Map<String, CustomItemEntry> itemsById = new LinkedHashMap<>();
    private final Map<String, TaskState> tasksById = new LinkedHashMap<>();

    private int nextSequence = INITIAL_SEQUENCE;
    private volatile boolean shuttingDown = false;

    private List<TryonWardrobeItem> femaleBuiltinTops = List.of();
    private List<TryonWardrobeItem> femaleBuiltinBottoms = List.of();
    private List<TryonWardrobeItem> maleBuiltinTops = List.of();
    private List<TryonWardrobeItem> maleBuiltinBottoms = List.of();
    private Map<String, String> femaleBuiltinMatrix = Map.of();
    private Map<String, String> maleBuiltinMatrix = Map.of();

    @Autowired
    public TryonWardrobeService(
            @Value("${tryon.storage.root:runtime-data/tryon}") String storageRootConfig,
            @Value("${tryon.wardrobe.max-custom-items-per-gender:5}") int maxCustomItemsPerGender,
            DataCatalogService dataCatalogService,
            TryonPathValidator pathValidator,
            TryonWorkerClient tryonWorkerClient,
            ObjectMapper objectMapper,
            HiddenSetService hiddenSetService) {
        String rootText = (storageRootConfig == null || storageRootConfig.isBlank())
                ? "runtime-data/tryon"
                : storageRootConfig.trim();
        this.storageRoot = Path.of(rootText).toAbsolutePath().normalize();
        this.maxCustomItemsPerGender = maxCustomItemsPerGender > 0 ? maxCustomItemsPerGender : 5;
        this.dataCatalogService = dataCatalogService;
        this.pathValidator = pathValidator;
        this.tryonWorkerClient = tryonWorkerClient;
        this.objectMapper = objectMapper;
        this.hiddenSetService = hiddenSetService;
    }

    /**
     * 兼容既有测试与直接构造调用方的 6 参构造器（默认使用同根目录的本地 HiddenSetService）。
     */
    public TryonWardrobeService(
            String storageRootConfig,
            int maxCustomItemsPerGender,
            DataCatalogService dataCatalogService,
            TryonPathValidator pathValidator,
            TryonWorkerClient tryonWorkerClient,
            ObjectMapper objectMapper) {
        this(storageRootConfig, maxCustomItemsPerGender, dataCatalogService, pathValidator,
                tryonWorkerClient, objectMapper,
                new HiddenSetService(storageRootConfig, pathValidator, objectMapper));
    }

    @PostConstruct
    public void init() {
        initBuiltinCatalogAndMatrix();
        hiddenSetService.init();
        stateLock.lock();
        try {
            ensureStorageDirectories();
            loadAndHealMetaLocked();
        } finally {
            stateLock.unlock();
        }
    }

    @PreDestroy
    public void shutdown() {
        shuttingDown = true;
        serialExecutor.shutdownNow();
        quickMatrixExecutor.shutdownNow();
        try {
            if (!serialExecutor.awaitTermination(3, TimeUnit.SECONDS)) {
                log.warn("Tryon serial worker 未在 3 秒内完成停机");
            }
            quickMatrixExecutor.awaitTermination(3, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    public TryonItemUploadResponse uploadItem(
            MultipartFile file,
            String name,
            String gender,
            String slot,
            String colorHex,
            String origPriceUsd,
            String priceUsd) {
        String validGender = pathValidator.validateGender(gender);
        String validSlot = pathValidator.validateSlot(slot);
        String validName = pathValidator.validateName(name);
        String validColorHex = pathValidator.validateColorHex(colorHex);
        ValidatedPrice validPrice = pathValidator.validatePrices(origPriceUsd, priceUsd);
        ValidatedImage validImage = pathValidator.validateImage(file);

        stateLock.lock();
        try {
            if (shuttingDown) {
                throw new TryonApiException(HttpStatus.SERVICE_UNAVAILABLE, "SERVICE_SHUTTING_DOWN", "服务正在停机，暂不接受上传");
            }
            ensureQuotaAvailableLocked(validGender);
        } finally {
            stateLock.unlock();
        }

        TryonHealthResponse health = tryonWorkerClient.checkHealth();
        if (!health.available()) {
            String message = (health.message() != null && !health.message().isBlank())
                    ? health.message()
                    : "试衣引擎当前离线，请先启动试衣推理服务";
            throw new TryonApiException(HttpStatus.SERVICE_UNAVAILABLE, "WORKER_UNAVAILABLE", message);
        }

        String itemId;
        String taskId;
        String thumbFilename;
        String thumbUrl;

        stateLock.lock();
        try {
            if (shuttingDown) {
                throw new TryonApiException(HttpStatus.SERVICE_UNAVAILABLE, "SERVICE_SHUTTING_DOWN", "服务正在停机，暂不接受上传");
            }
            ensureStorageDirectories();
            ensureQuotaAvailableLocked(validGender);

            int prevNextSequence = nextSequence;
            int seq = Math.max(INITIAL_SEQUENCE, nextSequence);
            itemId = "U" + seq;
            while (itemsById.containsKey(itemId)) {
                seq++;
                itemId = "U" + seq;
            }
            nextSequence = seq + 1;

            thumbFilename = itemId + validImage.extension();
            taskId = "task_" + itemId + "_" + shortUuid();
            thumbUrl = runtimeThumbUrl(validGender, thumbFilename);

            Path thumbPath = pathValidator.resolveSafePath(storageRoot, validGender, "thumbs", thumbFilename);
            try {
                atomicWriteBytes(thumbPath, validImage.bytes());
            } catch (IOException e) {
                nextSequence = prevNextSequence;
                throw new TryonApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "保存商品原图失败");
            }

            int oppositeCount = listReadyOppositeCandidatesLocked(validGender, validSlot, itemId).size();
            CustomItemMeta meta = new CustomItemMeta(
                    itemId,
                    validGender,
                    validSlot,
                    validName,
                    validColorHex,
                    validPrice.origPriceUsd(),
                    validPrice.priceUsd(),
                    thumbFilename,
                    Instant.now().toString(),
                    TryonTaskStatus.GENERATING_BASE.name()
            );

            TaskState task = new TaskState(
                    taskId,
                    itemId,
                    validGender,
                    validSlot,
                    TryonTaskStatus.GENERATING_BASE,
                    0,
                    1 + oppositeCount,
                    null,
                    null
            );

            itemsById.put(itemId, new CustomItemEntry(meta, taskId));
            tasksById.put(taskId, task);

            try {
                persistMetaLocked();
            } catch (IOException e) {
                itemsById.remove(itemId);
                tasksById.remove(taskId);
                nextSequence = prevNextSequence;
                deleteQuietly(thumbPath);
                throw new TryonApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化衣橱元数据失败");
            }

            String finalItemId = itemId;
            String finalTaskId = taskId;
            try {
                task.future = serialExecutor.submit(() -> runTryonTask(finalTaskId, finalItemId));
            } catch (RejectedExecutionException e) {
                itemsById.remove(itemId);
                tasksById.remove(taskId);
                nextSequence = prevNextSequence;
                deleteQuietly(thumbPath);
                try {
                    persistMetaLocked();
                } catch (IOException ioEx) {
                    log.warn("停机回滚 wardrobe-meta.json 失败: {}", ioEx.getMessage());
                }
                throw new TryonApiException(HttpStatus.SERVICE_UNAVAILABLE, "SERVICE_SHUTTING_DOWN", "服务正在停机，暂不接受上传");
            }
        } finally {
            stateLock.unlock();
        }

        return new TryonItemUploadResponse(
                itemId,
                taskId,
                TryonTaskStatus.GENERATING_BASE,
                validGender,
                validSlot,
                validName,
                validColorHex,
                validPrice.origPriceUsd(),
                validPrice.priceUsd(),
                thumbUrl
        );
    }

    /**
     * 商家新品快速试穿矩阵：上传 1 张新品平铺图，从购物车中由运营自选或系统自动匹配对侧单品，
     * 通过豆包 Seedream 5.0 并发生成（1 张单穿 + 所选/自动匹配搭配图），经标准 8 步精抠与 1080 等高对齐后写入动态衣橱。
     */
    public Map<String, Object> uploadQuickMatrix(
            MultipartFile file,
            String name,
            String gender,
            String slot,
            String partnerIdsCsv,
            String matchMode,
            String colorHex,
            String origPriceUsd,
            String priceUsd,
            String apiKeyOverride,
            String endpointOverride,
            String modelOverride) {
        if (seedreamTryonClient == null || tryonCutoutService == null) {
            throw new TryonApiException(HttpStatus.SERVICE_UNAVAILABLE, "SEEDREAM_NOT_READY", "云端试衣直连服务尚未初始化");
        }
        String resolvedKey = seedreamTryonClient.resolveApiKey(apiKeyOverride);
        if (resolvedKey.isEmpty()) {
            throw new TryonApiException(HttpStatus.BAD_REQUEST, "API_KEY_REQUIRED",
                    "请先在工作台填入豆包 Seedream API Key，或在本地配置 ARK_API_KEY");
        }

        String validGender = pathValidator.validateGender(gender);
        String validSlot = pathValidator.validateSlot(slot);
        String validName = pathValidator.validateName(name);
        String validColorHex = pathValidator.validateColorHex(colorHex);
        ValidatedPrice validPrice = pathValidator.validatePrices(origPriceUsd, priceUsd);
        ValidatedImage validImage = pathValidator.validateImage(file);
        String normalizedMode = "auto".equalsIgnoreCase(matchMode == null ? "" : matchMode.trim()) ? "auto" : "manual";
        List<String> partnerIds = resolveQuickPartners(validGender, validSlot, partnerIdsCsv, normalizedMode);

        String itemId;
        String taskId;
        String thumbFilename;
        String thumbUrl;

        stateLock.lock();
        try {
            if (shuttingDown) {
                throw new TryonApiException(HttpStatus.SERVICE_UNAVAILABLE, "SERVICE_SHUTTING_DOWN", "服务正在停机，暂不接受上传");
            }
            ensureStorageDirectories();
            ensureQuotaAvailableLocked(validGender);

            int prevNextSequence = nextSequence;
            int seq = Math.max(INITIAL_SEQUENCE, nextSequence);
            itemId = "U" + seq;
            while (itemsById.containsKey(itemId)) {
                seq++;
                itemId = "U" + seq;
            }
            nextSequence = seq + 1;

            // 先用原扩展名保存备份，精抠后统一替换为透明 .webp 缩略图（若原扩展名非 webp 也直接用 itemId + ".webp"）
            thumbFilename = itemId + ".webp";
            taskId = "task_" + itemId + "_" + shortUuid();
            thumbUrl = runtimeThumbUrl(validGender, thumbFilename);

            Path thumbPath = pathValidator.resolveSafePath(storageRoot, validGender, "thumbs", thumbFilename);
            try {
                // 先写入原图占位确保预览不 404，后台精抠完成后原子覆盖为标准透明 864x1152 webp
                atomicWriteBytes(thumbPath, validImage.bytes());
            } catch (IOException e) {
                nextSequence = prevNextSequence;
                throw new TryonApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "保存商品原图失败");
            }

            int totalImages = 1 + partnerIds.size();
            CustomItemMeta meta = new CustomItemMeta(
                    itemId,
                    validGender,
                    validSlot,
                    validName,
                    validColorHex,
                    validPrice.origPriceUsd(),
                    validPrice.priceUsd(),
                    thumbFilename,
                    Instant.now().toString(),
                    TryonTaskStatus.GENERATING_BASE.name()
            );

            TaskState task = new TaskState(
                    taskId,
                    itemId,
                    validGender,
                    validSlot,
                    TryonTaskStatus.GENERATING_BASE,
                    0,
                    totalImages,
                    null,
                    null
            );

            itemsById.put(itemId, new CustomItemEntry(meta, taskId));
            tasksById.put(taskId, task);

            try {
                persistMetaLocked();
            } catch (IOException e) {
                itemsById.remove(itemId);
                tasksById.remove(taskId);
                nextSequence = prevNextSequence;
                deleteQuietly(thumbPath);
                throw new TryonApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化衣橱元数据失败");
            }

            String finalItemId = itemId;
            String finalTaskId = taskId;
            byte[] rawGarmentBytes = validImage.bytes();
            String rawGarmentExt = validImage.extension();
            task.future = quickMatrixExecutor.submit(() -> runQuickMatrixTask(
                    finalTaskId, finalItemId, validGender, validSlot, validName,
                    rawGarmentBytes, rawGarmentExt, partnerIds,
                    resolvedKey, endpointOverride, modelOverride
            ));
        } finally {
            stateLock.unlock();
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("itemId", itemId);
        resp.put("taskId", taskId);
        resp.put("status", TryonTaskStatus.GENERATING_BASE.name());
        resp.put("gender", validGender);
        resp.put("slot", validSlot);
        resp.put("name", validName);
        resp.put("colorHex", validColorHex);
        resp.put("origPriceUsd", validPrice.origPriceUsd());
        resp.put("priceUsd", validPrice.priceUsd());
        resp.put("thumbUrl", thumbUrl);
        resp.put("partnerIds", partnerIds);
        resp.put("matchMode", normalizedMode);
        resp.put("totalImages", 1 + partnerIds.size());
        return resp;
    }

    private List<String> resolveQuickPartners(String gender, String slot, String partnerIdsCsv, String matchMode) {
        List<String> resolved = new ArrayList<>();
        Map<String, String> eggAlias = Map.ofEntries(
                Map.entry("EGG_F_COS_TOP", "C091"),
                Map.entry("EGG_F_COS_BOTTOM", "C101"),
                Map.entry("EGG_F_HERON_TOP", "C111"),
                Map.entry("EGG_F_HERON_BOTTOM", "C121"),
                Map.entry("EGG_F_LETTER_TOP", "C112"),
                Map.entry("EGG_F_LETTER_BOTTOM", "C122"),
                Map.entry("EGG_M_STAGE_TOP", "T007"),
                Map.entry("EGG_M_STAGE_BOTTOM", "K008"),
                Map.entry("EGG_M_SUIT_TOP", "T005"),
                Map.entry("EGG_M_SUIT_BOTTOM", "K005"),
                Map.entry("EGG_M_CAMPUS_TOP", "T002"),
                Map.entry("EGG_M_CAMPUS_BOTTOM", "K007")
        );
        // 1) 运营自选模式：读取运营勾选的全部有效对侧单品（单次最多 6 件防接口限流）
        if (!"auto".equals(matchMode) && partnerIdsCsv != null && !partnerIdsCsv.isBlank()) {
            for (String token : partnerIdsCsv.split("[,;\\s]+")) {
                String id = token.trim();
                if (id.isEmpty()) {
                    continue;
                }
                id = eggAlias.getOrDefault(id, id);
                if (!id.matches("^[A-Za-z0-9]{2,16}$")) {
                    continue;
                }
                if (!resolved.contains(id)) {
                    resolved.add(id);
                }
                if (resolved.size() >= 6) {
                    break;
                }
            }
        }
        // 2) 自动匹配模式（或未手动勾选时）：实时读取当前购物车同性别对侧单品自动匹配（优先匹配前 3 件）
        CartService resolvedCartService = cartServiceProvider != null ? cartServiceProvider.getIfAvailable() : null;
        if (resolved.isEmpty() && resolvedCartService != null) {
            String oppSlot = "top".equals(slot) ? "bottom" : "top";
            try {
                var cartResp = resolvedCartService.listCartItems(gender);
                if (cartResp != null && cartResp.items() != null) {
                    for (var ci : cartResp.items()) {
                        if (ci == null || !oppSlot.equalsIgnoreCase(ci.slot())) {
                            continue;
                        }
                        String realId = "top".equals(oppSlot)
                                ? (ci.equipTopId() != null && !ci.equipTopId().isBlank() ? ci.equipTopId() : ci.itemId())
                                : (ci.equipBottomId() != null && !ci.equipBottomId().isBlank() ? ci.equipBottomId() : ci.itemId());
                        realId = eggAlias.getOrDefault(realId, realId);
                        if (realId != null && realId.matches("^[A-Za-z0-9]{2,16}$")
                                && !realId.startsWith("CI")
                                && !resolved.contains(realId)) {
                            resolved.add(realId);
                            if (resolved.size() >= 3) {
                                break;
                            }
                        }
                    }
                }
            } catch (Exception ex) {
                log.warn("自动匹配读取购物车对侧单品失败，使用兜底推荐: {}", ex.getMessage());
            }
        }
        if (resolved.isEmpty()) {
            if ("female".equals(gender)) {
                resolved.addAll("top".equals(slot) ? List.of("C101", "C121") : List.of("C091", "C111"));
            } else {
                resolved.addAll("top".equals(slot) ? List.of("K008", "K005") : List.of("T007", "T005"));
            }
        }
        return resolved;
    }

    private void runQuickMatrixTask(
            String taskId,
            String itemId,
            String gender,
            String slot,
            String garmentName,
            byte[] rawGarmentBytes,
            String rawGarmentExt,
            List<String> partnerIds,
            String apiKey,
            String endpointOverride,
            String modelOverride) {
        try {
            String dir = "female".equals(gender) ? "assets/tryon" : "assets/tryon-male";
            byte[] baseModelBytes = readClassPathResourceBytes("static/" + dir + "/NONE_NONE.webp");
            String baseModelUri = tryonCutoutService.prepareReferenceDataUri(baseModelBytes, ".webp");
            String garmentUri = tryonCutoutService.prepareReferenceDataUri(rawGarmentBytes, rawGarmentExt);

            record GenSpec(String filename, List<String> refUris, String prompt) {}
            List<GenSpec> specs = new ArrayList<>();

            // 1) 单穿基准图
            String soloFile = soloFilename(itemId, slot);
            String soloPrompt = buildSeedreamSoloPrompt(gender, slot, garmentName);
            specs.add(new GenSpec(soloFile, List.of(baseModelUri, garmentUri), soloPrompt));

            // 2) 与所选 1–2 件购物车对侧单品的组合图
            for (String partnerId : partnerIds) {
                String comboFile = "top".equals(slot)
                        ? (itemId + "_" + partnerId + ".webp")
                        : (partnerId + "_" + itemId + ".webp");
                String partnerSoloRel = "top".equals(slot)
                        ? ("static/" + dir + "/NONE_" + partnerId + ".webp")
                        : ("static/" + dir + "/" + partnerId + "_NONE.webp");
                List<String> refs = new ArrayList<>();
                boolean usedPartnerSolo = false;
                if (new ClassPathResource(partnerSoloRel).exists()) {
                    byte[] partnerSoloBytes = readClassPathResourceBytes(partnerSoloRel);
                    refs.add(tryonCutoutService.prepareReferenceDataUri(partnerSoloBytes, ".webp"));
                    refs.add(garmentUri);
                    usedPartnerSolo = true;
                } else {
                    refs.add(baseModelUri);
                    refs.add(garmentUri);
                    String partnerThumbRel = "static/" + dir + "/thumbs/" + partnerId + ".webp";
                    if (new ClassPathResource(partnerThumbRel).exists()) {
                        byte[] partnerThumbBytes = readClassPathResourceBytes(partnerThumbRel);
                        refs.add(tryonCutoutService.prepareReferenceDataUri(partnerThumbBytes, ".webp"));
                    }
                }
                String comboPrompt = buildSeedreamComboPrompt(gender, slot, garmentName, usedPartnerSolo);
                specs.add(new GenSpec(comboFile, refs, comboPrompt));
            }

            // 并发调用豆包 Seedream 5.0 生成全部 1 + N 张图
            AtomicInteger generatedCount = new AtomicInteger(0);
            List<CompletableFuture<Map.Entry<String, byte[]>>> futures = new ArrayList<>(specs.size());
            for (GenSpec spec : specs) {
                futures.add(CompletableFuture.supplyAsync(() -> {
                    try {
                        byte[] imgBytes = seedreamTryonClient.generateTryonImage(
                                apiKey, endpointOverride, modelOverride, spec.refUris(), spec.prompt());
                        int doneNow = generatedCount.incrementAndGet();
                        stateLock.lock();
                        try {
                            TaskState t = tasksById.get(taskId);
                            if (t != null && !t.cancelled) {
                                t.progressDone = Math.min(t.progressTotal - 1, Math.max(0, doneNow - 1));
                                t.status = TryonTaskStatus.BASE_READY;
                            }
                        } finally {
                            stateLock.unlock();
                        }
                        return Map.entry(spec.filename(), imgBytes);
                    } catch (Exception ex) {
                        throw new RuntimeException(ex);
                    }
                }, quickMatrixExecutor));
            }

            List<Map.Entry<String, byte[]>> generated = new ArrayList<>(specs.size());
            for (CompletableFuture<Map.Entry<String, byte[]>> f : futures) {
                generated.add(f.join());
            }

            // 检查是否已被用户中途删除
            stateLock.lock();
            try {
                CustomItemEntry entry = itemsById.get(itemId);
                TaskState task = tasksById.get(taskId);
                if (shuttingDown || entry == null || task == null || task.cancelled) {
                    return;
                }
            } finally {
                stateLock.unlock();
            }

            // 批量执行标准 8 步精抠 + H=1080/fg_h=1037 等高对齐 + thumb 864x1152 透明对齐 + bleed=0 无损 WebP 保存
            Path thumbPath = pathValidator.resolveSafePath(storageRoot, gender, "thumbs", itemId + ".webp");
            List<TryonCutoutService.CutoutJob> cutoutJobs = new ArrayList<>(1 + generated.size());
            cutoutJobs.add(new TryonCutoutService.CutoutJob(rawGarmentBytes, thumbPath, "thumb"));
            for (Map.Entry<String, byte[]> entry : generated) {
                Path outPath = pathValidator.resolveSafePath(storageRoot, gender, entry.getKey());
                cutoutJobs.add(new TryonCutoutService.CutoutJob(entry.getValue(), outPath, "model"));
            }
            String cutoutBackend = tryonCutoutService.processBatch(cutoutJobs);
            log.info("快速试穿矩阵 {} 完成（共 {} 张模型图 + 1 张缩略图，抠图引擎={}）", itemId, generated.size(), cutoutBackend);

            stateLock.lock();
            try {
                CustomItemEntry entry = itemsById.get(itemId);
                TaskState task = tasksById.get(taskId);
                if (shuttingDown || entry == null || task == null || task.cancelled) {
                    return;
                }
                task.progressDone = task.progressTotal;
                task.status = TryonTaskStatus.COMPLETED;
                task.previewUrl = runtimeAssetUrl(gender, soloFile);
                updateItemMetaStatusLocked(itemId, TryonTaskStatus.COMPLETED);
                persistMetaLocked();
            } finally {
                stateLock.unlock();
            }
        } catch (Throwable ex) {
            Throwable root = ex;
            while (root.getCause() != null && (root instanceof java.util.concurrent.CompletionException || root instanceof RuntimeException)) {
                root = root.getCause();
            }
            handleTaskFailure(taskId, itemId, root);
        }
    }

    private static String buildSeedreamSoloPrompt(String gender, String slot, String garmentName) {
        String genderLabel = "female".equals(gender) ? "亚洲年轻女模特" : "亚洲年轻男模特";
        String replacePart = "top".equals(slot) ? "上衣替换为图2的新款上衣" : "下装替换为图2的新款下装";
        String keepPart = "top".equals(slot) ? "下装保持图1原有基础打底短裤/下装不变" : "上衣保持图1原有基础白色打底上衣不变";
        return "严格保持图1中同一位" + genderLabel + "的五官面容、发型、肤色、身材比例与正面垂直站姿，只将"
                + replacePart + "（" + garmentName + "），" + keepPart
                + "。要求：服装颜色、面料质感、版型剪裁和细节图案严格忠实还原图2；"
                + "纯白无缝棚拍背景(#FFFFFF)，柔和均匀正面棚拍光，从头顶到双脚鞋底完整全身入画且四周留白，无任何文字、Logo或阴影杂物。";
    }

    private static String buildSeedreamComboPrompt(String gender, String slot, String garmentName, boolean usedPartnerSolo) {
        String genderLabel = "female".equals(gender) ? "亚洲年轻女模特" : "亚洲年轻男模特";
        if (usedPartnerSolo) {
            String replacePart = "top".equals(slot) ? "上衣替换为图2的新款上衣" : "下装替换为图2的新款下装";
            String keepPart = "top".equals(slot) ? "下装与鞋袜严格保持图1完全不变" : "上衣与鞋袜严格保持图1完全不变";
            return "严格保持图1中同一位" + genderLabel + "的五官面容、发型、肤色、身材比例与正面垂直站姿，"
                    + keepPart + "，仅将" + replacePart + "（" + garmentName + "）。"
                    + "要求：新换服装的版型、颜色与细节100%忠实还原图2，上下装腰线衔接自然真实；"
                    + "纯白无缝棚拍背景(#FFFFFF)，柔和均匀正面棚拍光，从头顶到双脚完整全身入画且四周留白，无任何文字、水印或杂物。";
        }
        String comboDesc = "top".equals(slot)
                ? "上身穿图2的新款上衣（" + garmentName + "），下身穿图3的下装单品"
                : "上身穿图3的上衣单品，下身穿图2的新款下装（" + garmentName + "）";
        return "严格保持图1中同一位" + genderLabel + "的五官面容、发型、身形与正面垂直站姿，让模特" + comboDesc
                + "，两件服装颜色版型严格忠实还原参考图。纯白无缝棚拍背景(#FFFFFF)，从头顶到双脚完整全身入画且四周留白，无文字水印。";
    }

    public TryonTaskView getTask(String taskId) {
        String validTaskId = pathValidator.validateTaskId(taskId);
        stateLock.lock();
        try {
            TaskState task = tasksById.get(validTaskId);
            if (task == null) {
                throw new TryonApiException(HttpStatus.NOT_FOUND, "TASK_NOT_FOUND", "未找到试衣任务: " + validTaskId);
            }
            return task.toView();
        } finally {
            stateLock.unlock();
        }
    }

    public TryonWardrobeResponse getWardrobe(String gender) {
        String validGender = pathValidator.validateGender(gender);
        List<HiddenSetRule> hiddenSets = hiddenSetService.listForGender(validGender);
        stateLock.lock();
        try {
            List<TryonWardrobeItem> tops = new ArrayList<>(
                    "female".equals(validGender) ? femaleBuiltinTops : maleBuiltinTops);
            List<TryonWardrobeItem> bottoms = new ArrayList<>(
                    "female".equals(validGender) ? femaleBuiltinBottoms : maleBuiltinBottoms);
            Map<String, String> matrixMap = new LinkedHashMap<>(
                    "female".equals(validGender) ? femaleBuiltinMatrix : maleBuiltinMatrix);
            List<TryonCustomItemView> customItems = new ArrayList<>();

            List<String> readyCustomTopIds = new ArrayList<>();
            List<String> readyCustomBottomIds = new ArrayList<>();

            for (CustomItemEntry entry : itemsById.values()) {
                CustomItemMeta meta = entry.meta;
                if (!validGender.equals(meta.gender())) {
                    continue;
                }
                TaskState task = tasksById.get(entry.activeTaskId);
                TryonTaskStatus status = task != null ? task.status : parseStatusOrFailed(meta.lastTaskStatus());
                int progressDone = task != null ? task.progressDone : 0;
                int progressTotal = task != null ? task.progressTotal : 1;
                String previewUrl = task != null ? task.previewUrl : null;
                String error = task != null ? task.error : null;

                String thumbUrl = runtimeThumbUrl(validGender, meta.thumbFilename());
                customItems.add(new TryonCustomItemView(
                        meta.itemId(),
                        meta.name(),
                        meta.gender(),
                        meta.slot(),
                        meta.colorHex(),
                        meta.origPriceUsd(),
                        meta.priceUsd(),
                        thumbUrl,
                        entry.activeTaskId,
                        status,
                        progressDone,
                        progressTotal,
                        previewUrl,
                        error
                ));

                if ((status == TryonTaskStatus.BASE_READY || status == TryonTaskStatus.COMPLETED)
                        && hasValidSoloFile(validGender, meta.itemId(), meta.slot())) {
                    TryonWardrobeItem item = new TryonWardrobeItem(
                            meta.itemId(),
                            meta.name(),
                            meta.name(),
                            "female".equals(validGender) ? "女装" : "男装",
                            meta.slot(),
                            validGender,
                            "自定义",
                            meta.colorHex(),
                            meta.origPriceUsd(),
                            meta.priceUsd(),
                            thumbUrl,
                            true,
                            status
                    );
                    if ("top".equals(meta.slot())) {
                        tops.add(item);
                        readyCustomTopIds.add(meta.itemId());
                    } else {
                        bottoms.add(item);
                        readyCustomBottomIds.add(meta.itemId());
                    }
                }
            }

            for (String topId : readyCustomTopIds) {
                String soloKey = topId + "_NONE";
                String soloFile = soloKey + ".webp";
                if (hasNonEmptyStorageFile(validGender, soloFile)) {
                    matrixMap.put(soloKey, runtimeAssetUrl(validGender, soloFile));
                }
                for (TryonWardrobeItem bottom : bottoms) {
                    String comboKey = topId + "_" + bottom.itemId();
                    String comboFile = comboKey + ".webp";
                    if (hasNonEmptyStorageFile(validGender, comboFile)) {
                        matrixMap.put(comboKey, runtimeAssetUrl(validGender, comboFile));
                    }
                }
            }

            List<String> builtinTopIds = "female".equals(validGender) ? FEMALE_BUILTIN_TOPS : MALE_BUILTIN_TOPS;
            for (String bottomId : readyCustomBottomIds) {
                String soloKey = "NONE_" + bottomId;
                String soloFile = soloKey + ".webp";
                if (hasNonEmptyStorageFile(validGender, soloFile)) {
                    matrixMap.put(soloKey, runtimeAssetUrl(validGender, soloFile));
                }
                for (String topId : builtinTopIds) {
                    String comboKey = topId + "_" + bottomId;
                    String comboFile = comboKey + ".webp";
                    if (hasNonEmptyStorageFile(validGender, comboFile)) {
                        matrixMap.put(comboKey, runtimeAssetUrl(validGender, comboFile));
                    }
                }
            }

            // 全量扫描运行期目录，补齐自定义单品与男装新款(T*/K*)等全部已生成组合图
            Set<String> readyCustomSet = new java.util.HashSet<>(readyCustomTopIds);
            readyCustomSet.addAll(readyCustomBottomIds);
            if (!readyCustomSet.isEmpty()) {
                Path genderDir = pathValidator.resolveSafePath(storageRoot, validGender);
                if (Files.isDirectory(genderDir)) {
                    try (Stream<Path> stream = Files.list(genderDir)) {
                        stream.filter(Files::isRegularFile).forEach(p -> {
                            String fname = p.getFileName().toString();
                            if (!fname.endsWith(".webp") || fname.startsWith(".")) {
                                return;
                            }
                            String stem = fname.substring(0, fname.length() - 5);
                            int sep = stem.indexOf('_');
                            if (sep <= 0 || sep >= stem.length() - 1 || stem.indexOf('_', sep + 1) >= 0) {
                                return;
                            }
                            String left = stem.substring(0, sep);
                            String right = stem.substring(sep + 1);
                            if (readyCustomSet.contains(left) || readyCustomSet.contains(right)) {
                                try {
                                    if (Files.size(p) > 0L) {
                                        matrixMap.put(stem, runtimeAssetUrl(validGender, fname));
                                    }
                                } catch (IOException ignored) {
                                    // ignore unreadable file
                                }
                            }
                        });
                    } catch (IOException ignored) {
                        // ignore scan error
                    }
                }
            }

            return new TryonWardrobeResponse(
                    validGender,
                    maxCustomItemsPerGender,
                    customItems.size(),
                    tops,
                    bottoms,
                    customItems,
                    matrixMap,
                    hiddenSets
            );
        } finally {
            stateLock.unlock();
        }
    }

    public TryonDeleteResponse deleteItem(String itemId) {
        String validItemId = pathValidator.validateItemId(itemId);
        stateLock.lock();
        try {
            CustomItemEntry entry = itemsById.get(validItemId);
            if (entry == null) {
                throw new TryonApiException(HttpStatus.NOT_FOUND, "ITEM_NOT_FOUND", "未找到自定义商品: " + validItemId);
            }

            String gender = entry.meta.gender();
            String cancelledTaskId = entry.activeTaskId;
            TaskState task = cancelledTaskId != null ? tasksById.get(cancelledTaskId) : null;
            if (task != null) {
                task.cancelled = true;
                if (task.status == TryonTaskStatus.GENERATING_BASE || task.status == TryonTaskStatus.BASE_READY) {
                    task.status = TryonTaskStatus.CANCELLED;
                    task.error = "已取消（商品已删除）";
                }
                if (task.future != null) {
                    task.future.cancel(false);
                }
            }

            itemsById.remove(validItemId);
            int removedFiles = deleteItemFilesLocked(validItemId, gender, entry.meta.thumbFilename());
            try {
                persistMetaLocked();
            } catch (IOException e) {
                throw new TryonApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "更新衣橱元数据失败");
            }

            return new TryonDeleteResponse(validItemId, gender, true, removedFiles, cancelledTaskId);
        } finally {
            stateLock.unlock();
        }
    }

    private void runTryonTask(String taskId, String itemId) {
        String gender;
        String slot;
        String thumbFilename;
        ValidatedImage garmentImage;

        stateLock.lock();
        try {
            CustomItemEntry entry = itemsById.get(itemId);
            TaskState task = tasksById.get(taskId);
            if (shuttingDown || entry == null || task == null || task.cancelled) {
                return;
            }
            gender = entry.meta.gender();
            slot = entry.meta.slot();
            thumbFilename = entry.meta.thumbFilename();
            Path thumbPath = pathValidator.resolveSafePath(storageRoot, gender, "thumbs", thumbFilename);
            byte[] garmentBytes = Files.readAllBytes(thumbPath);
            garmentImage = toValidatedImage(thumbFilename, garmentBytes);
        } catch (Throwable ex) {
            handleTaskFailure(taskId, itemId, ex);
            return;
        } finally {
            stateLock.unlock();
        }

        try {
            // Stage 1：无锁调用 worker 生成单穿图
            WorkerGenerateResult stage1Result = tryonWorkerClient.generate(gender, slot, garmentImage, null, true);

            String soloFilename = soloFilename(itemId, slot);
            byte[] soloBytes = stage1Result.webpBytes();

            stateLock.lock();
            List<OppositeCandidate> opposites;
            try {
                CustomItemEntry entry = itemsById.get(itemId);
                TaskState task = tasksById.get(taskId);
                if (shuttingDown || entry == null || task == null || task.cancelled) {
                    return;
                }
                Path soloPath = pathValidator.resolveSafePath(storageRoot, gender, soloFilename);
                atomicWriteBytes(soloPath, soloBytes);

                opposites = listReadyOppositeCandidatesLocked(gender, slot, itemId);
                task.status = TryonTaskStatus.BASE_READY;
                task.progressDone = 1;
                task.progressTotal = 1 + opposites.size();
                task.previewUrl = runtimeAssetUrl(gender, soloFilename);
                updateItemMetaStatusLocked(itemId, TryonTaskStatus.BASE_READY);
                persistMetaLocked();
            } finally {
                stateLock.unlock();
            }

            // Stage 2：串行遍历当前所有存活的对侧单品生成组合图
            for (OppositeCandidate opp : opposites) {
                String stage2Slot;
                ValidatedImage stage2Garment;
                byte[] stage2Base;
                String comboFilename = "top".equals(slot)
                        ? (itemId + "_" + opp.itemId + ".webp")
                        : (opp.itemId + "_" + itemId + ".webp");

                stateLock.lock();
                try {
                    CustomItemEntry entry = itemsById.get(itemId);
                    TaskState task = tasksById.get(taskId);
                    if (shuttingDown || entry == null || task == null || task.cancelled) {
                        return;
                    }
                    if (opp.custom && !itemsById.containsKey(opp.itemId)) {
                        task.progressTotal = Math.max(task.progressDone, task.progressTotal - 1);
                        continue;
                    }
                    Path comboPath = pathValidator.resolveSafePath(storageRoot, gender, comboFilename);
                    if (Files.isRegularFile(comboPath) && Files.size(comboPath) > 0L) {
                        task.progressDone = Math.min(task.progressTotal, task.progressDone + 1);
                        continue;
                    }

                    if ("top".equals(slot)) {
                        stage2Slot = "top";
                        stage2Garment = garmentImage;
                        stage2Base = readOppositeSoloBottomBytesLocked(gender, opp);
                    } else {
                        stage2Slot = "bottom";
                        stage2Garment = garmentImage;
                        stage2Base = readOppositeSoloTopBytesLocked(gender, opp);
                    }
                    if (stage2Garment == null || stage2Base == null) {
                        task.progressTotal = Math.max(task.progressDone, task.progressTotal - 1);
                        continue;
                    }
                } finally {
                    stateLock.unlock();
                }

                WorkerGenerateResult stage2Result =
                        tryonWorkerClient.generate(gender, stage2Slot, stage2Garment, stage2Base, true);

                stateLock.lock();
                try {
                    CustomItemEntry entry = itemsById.get(itemId);
                    TaskState task = tasksById.get(taskId);
                    if (shuttingDown || entry == null || task == null || task.cancelled) {
                        return;
                    }
                    if (opp.custom && !itemsById.containsKey(opp.itemId)) {
                        task.progressTotal = Math.max(task.progressDone, task.progressTotal - 1);
                        continue;
                    }
                    Path comboPath = pathValidator.resolveSafePath(storageRoot, gender, comboFilename);
                    atomicWriteBytes(comboPath, stage2Result.webpBytes());
                    task.progressDone = Math.min(task.progressTotal, task.progressDone + 1);
                } finally {
                    stateLock.unlock();
                }
            }

            stateLock.lock();
            try {
                CustomItemEntry entry = itemsById.get(itemId);
                TaskState task = tasksById.get(taskId);
                if (shuttingDown || entry == null || task == null || task.cancelled) {
                    return;
                }
                task.progressDone = task.progressTotal;
                task.status = TryonTaskStatus.COMPLETED;
                updateItemMetaStatusLocked(itemId, TryonTaskStatus.COMPLETED);
                persistMetaLocked();
            } finally {
                stateLock.unlock();
            }
        } catch (Throwable ex) {
            handleTaskFailure(taskId, itemId, ex);
        }
    }

    private void handleTaskFailure(String taskId, String itemId, Throwable ex) {
        if (shuttingDown) {
            return;
        }
        stateLock.lock();
        try {
            TaskState task = tasksById.get(taskId);
            CustomItemEntry entry = itemsById.get(itemId);
            if (task == null || task.cancelled || entry == null) {
                return;
            }
            task.status = TryonTaskStatus.FAILED;
            task.error = safeErrorMessage(ex);
            updateItemMetaStatusLocked(itemId, TryonTaskStatus.FAILED);
            try {
                persistMetaLocked();
            } catch (IOException ioEx) {
                log.warn("写入失败任务状态到 wardrobe-meta.json 时出错: {}", ioEx.getMessage());
            }
        } finally {
            stateLock.unlock();
        }
    }

    private void initBuiltinCatalogAndMatrix() {
        this.femaleBuiltinTops = buildBuiltinItems("female", "top", FEMALE_BUILTIN_TOPS);
        this.femaleBuiltinBottoms = buildBuiltinItems("female", "bottom", FEMALE_BUILTIN_BOTTOMS);
        this.maleBuiltinTops = buildBuiltinItems("male", "top", MALE_BUILTIN_TOPS);
        this.maleBuiltinBottoms = buildBuiltinItems("male", "bottom", MALE_BUILTIN_BOTTOMS);
        this.femaleBuiltinMatrix = buildBuiltinMatrix("female", FEMALE_BUILTIN_TOPS, FEMALE_BUILTIN_BOTTOMS);
        this.maleBuiltinMatrix = buildBuiltinMatrix("male", MALE_BUILTIN_TOPS, MALE_BUILTIN_BOTTOMS);
    }

    private List<TryonWardrobeItem> buildBuiltinItems(String gender, String slot, List<String> ids) {
        List<TryonWardrobeItem> result = new ArrayList<>(ids.size());
        String thumbPrefix = "female".equals(gender) ? "assets/tryon/thumbs/" : "assets/tryon-male/thumbs/";
        for (String id : ids) {
            String thumbUrl = thumbPrefix + id + ".webp";
            if ("C062".equals(id)) {
                result.add(new TryonWardrobeItem(
                        "C062",
                        "黑色高腰A字半身裙",
                        "Black High-Waist A-Line Skirt",
                        "女装",
                        "bottom",
                        "female",
                        "黑色",
                        "#22252A",
                        27.99,
                        19.99,
                        thumbUrl,
                        false,
                        TryonTaskStatus.COMPLETED
                ));
                continue;
            }
            TryonWardrobeItem extraFemale = buildExtraFemaleBuiltinItem(id, slot, gender, thumbUrl);
            if (extraFemale != null) {
                result.add(extraFemale);
                continue;
            }
            if ("M002".equals(id)) {
                result.add(new TryonWardrobeItem(
                        "M002",
                        "酒红高腰西装裤（男款）",
                        "Burgundy Straight Trousers (Men)",
                        "男装",
                        "bottom",
                        "male",
                        "酒红",
                        "#722F37",
                        29.99,
                        22.99,
                        thumbUrl,
                        false,
                        TryonTaskStatus.COMPLETED
                ));
                continue;
            }
            CatalogItem cat = dataCatalogService.findCatalogItem(id)
                    .orElseThrow(() -> new IllegalStateException("缺失内置试衣目录商品: " + id));
            result.add(new TryonWardrobeItem(
                    cat.itemId(),
                    cat.nameZh(),
                    cat.nameEn(),
                    cat.category(),
                    slot,
                    gender,
                    cat.color(),
                    cat.colorHex(),
                    cat.origPriceUsd(),
                    cat.priceUsd(),
                    thumbUrl,
                    false,
                    TryonTaskStatus.COMPLETED
            ));
        }
        return List.copyOf(result);
    }

    private TryonWardrobeItem buildExtraFemaleBuiltinItem(String id, String slot, String gender, String thumbUrl) {
        return switch (id) {
            case "C071" -> new TryonWardrobeItem(
                    "C071", "雾灰蕾丝系带开衫", "Mist Grey Lace Tie Cardigan",
                    "女装", slot, gender, "浅灰", "#9EA3AB", 34.99, 24.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C072" -> new TryonWardrobeItem(
                    "C072", "摩卡粗棒针开衫", "Mocha Chunky Knit Cardigan",
                    "女装", slot, gender, "摩卡棕", "#7A5C48", 38.99, 27.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C073" -> new TryonWardrobeItem(
                    "C073", "奶白绞花毛衣", "Cream Cable-Knit Sweater",
                    "女装", slot, gender, "奶白", "#F3EFE4", 35.99, 25.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C074" -> new TryonWardrobeItem(
                    "C074", "藏青刺绣卫衣", "Navy Embroidered Sweatshirt",
                    "女装", slot, gender, "藏青", "#1D2D50", 31.99, 22.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C075" -> new TryonWardrobeItem(
                    "C075", "奶白泡泡袖衬衫", "Cream Puff-Sleeve Blouse",
                    "女装", slot, gender, "奶白", "#F6F2E8", 29.99, 21.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C091" -> new TryonWardrobeItem(
                    "C091", "雾蓝珍珠蕾丝胸衣", "Mist Blue Pearl Lace Corset Top",
                    "女装", slot, gender, "雾蓝", "#738CA3", 42.99, 29.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C111" -> new TryonWardrobeItem(
                    "C111", "月白交领冰蓝披帛上衣", "Moon White Cross-Collar Ice-Blue Stole Top",
                    "女装", slot, gender, "月白", "#DDEAF4", 45.99, 31.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C112" -> new TryonWardrobeItem(
                    "C112", "冰蓝金边樱粉结马甲衬衫", "Sky Blue Gold-Trim Vest Blouse with Pink Bow",
                    "女装", slot, gender, "冰蓝", "#89B9DB", 49.99, 35.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C081" -> new TryonWardrobeItem(
                    "C081", "灰蓝垂感阔腿裤", "Slate Blue Drape Wide-Leg Pants",
                    "女装", slot, gender, "雾霾蓝", "#6C8EAD", 32.99, 23.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C082" -> new TryonWardrobeItem(
                    "C082", "格纹斜裁拼接裙", "Plaid Bias-Cut Midi Skirt",
                    "女装", slot, gender, "咖格", "#6B5344", 33.99, 24.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C083" -> new TryonWardrobeItem(
                    "C083", "蓝灰细格蛋糕裙", "Blue-Grey Gingham Tiered Skirt",
                    "女装", slot, gender, "蓝灰", "#7C8C9E", 30.99, 22.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C084" -> new TryonWardrobeItem(
                    "C084", "藏青格纹织带牛仔裤", "Navy Plaid-Trim Denim Jeans",
                    "女装", slot, gender, "藏青", "#243452", 36.99, 26.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C085" -> new TryonWardrobeItem(
                    "C085", "千鸟格百褶短裙", "Houndstooth Pleated Mini Skirt",
                    "女装", slot, gender, "黑白格", "#3A3D42", 26.99, 18.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C101" -> new TryonWardrobeItem(
                    "C101", "雾蓝蕾丝六层蓬蓬裙", "Mist Blue 6-Tier Lace Cake Skirt",
                    "女装", slot, gender, "雾蓝", "#7A93AA", 48.99, 34.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C121" -> new TryonWardrobeItem(
                    "C121", "藏青樱粉流苏百褶长裙", "Navy Pleated Skirt with Sakura Tassel Belt",
                    "女装", slot, gender, "藏青", "#1D2C4D", 46.99, 32.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            case "C122" -> new TryonWardrobeItem(
                    "C122", "冰蓝云纹金边荷叶半裙", "Sky Blue Cloud-Pattern Gold-Trim Ruffle Skirt",
                    "女装", slot, gender, "冰蓝", "#98C4E2", 48.99, 34.99,
                    thumbUrl, false, TryonTaskStatus.COMPLETED);
            default -> null;
        };
    }

    private Map<String, String> buildBuiltinMatrix(String gender, List<String> topIds, List<String> bottomIds) {
        String relDir = "female".equals(gender) ? "assets/tryon" : "assets/tryon-male";
        Map<String, String> matrix = new LinkedHashMap<>();

        List<String> allTops = new ArrayList<>(1 + topIds.size());
        allTops.add("NONE");
        allTops.addAll(topIds);

        List<String> allBottoms = new ArrayList<>(1 + bottomIds.size());
        allBottoms.add("NONE");
        allBottoms.addAll(bottomIds);

        for (String top : allTops) {
            for (String bottom : allBottoms) {
                String key = top + "_" + bottom;
                String relPath = relDir + "/" + key + ".webp";
                if (new ClassPathResource("static/" + relPath).exists()) {
                    matrix.put(key, relPath);
                }
            }
        }
        return Map.copyOf(matrix);
    }

    private void loadAndHealMetaLocked() {
        itemsById.clear();
        tasksById.clear();
        Path metaFile = pathValidator.resolveSafePath(storageRoot, WARDROBE_META_FILENAME);
        if (!Files.isRegularFile(metaFile)) {
            this.nextSequence = Math.max(INITIAL_SEQUENCE, scanDiskMaxSequenceLocked() + 1);
            return;
        }

        WardrobeMetaStore store;
        try {
            if (Files.size(metaFile) == 0L) {
                this.nextSequence = Math.max(INITIAL_SEQUENCE, scanDiskMaxSequenceLocked() + 1);
                return;
            }
            String json = Files.readString(metaFile, StandardCharsets.UTF_8);
            if (json == null || json.isBlank()) {
                healCorruptMetaFileLocked(metaFile, "内容为空白");
                return;
            }
            store = objectMapper.readValue(json, WardrobeMetaStore.class);
            if (store == null) {
                healCorruptMetaFileLocked(metaFile, "反序列化结果为 null");
                return;
            }
        } catch (Exception e) {
            healCorruptMetaFileLocked(metaFile, e.getClass().getSimpleName() + ": " + e.getMessage());
            return;
        }

        int maxParsedSeq = 0;
        boolean dirty = false;

        List<RestoredCandidate> candidates = new ArrayList<>();
        for (CustomItemMeta raw : store.items()) {
            if (raw == null) {
                dirty = true;
                continue;
            }
            try {
                String validItemId = pathValidator.validateItemId(raw.itemId());
                String validGender = pathValidator.validateGender(raw.gender());
                String validSlot = pathValidator.validateSlot(raw.slot());
                String validName = pathValidator.validateName(raw.name());
                String validColorHex = pathValidator.validateColorHex(raw.colorHex());
                String thumbFilename = raw.thumbFilename();
                Path thumbPath = pathValidator.resolveSafePath(storageRoot, validGender, "thumbs", thumbFilename);

                double origPrice = raw.origPriceUsd();
                double price = raw.priceUsd();
                if (!isValidRestoredPrice(origPrice, price)) {
                    log.warn("wardrobe-meta 条目 {} 价格非法 ({} / {})，已规范回退默认值",
                            validItemId, origPrice, price);
                    origPrice = TryonPathValidator.DEFAULT_ORIG_PRICE_USD.doubleValue();
                    price = TryonPathValidator.DEFAULT_PRICE_USD.doubleValue();
                    dirty = true;
                }

                Matcher seqMatcher = CUSTOM_SEQ_PATTERN.matcher(validItemId);
                if (seqMatcher.matches()) {
                    try {
                        int seqVal = Integer.parseInt(seqMatcher.group(1));
                        if (seqVal > maxParsedSeq) {
                            maxParsedSeq = seqVal;
                        }
                    } catch (NumberFormatException ignored) {
                        // 超出 int 范围的序号不参与数值递增
                    }
                }

                if (itemsById.containsKey(validItemId)) {
                    dirty = true;
                    continue;
                }

                boolean thumbExists = Files.isRegularFile(thumbPath) && Files.size(thumbPath) > 0L;
                boolean soloExists = hasValidSoloFile(validGender, validItemId, validSlot);
                TryonTaskStatus rawStatus = parseStatusOrFailed(raw.lastTaskStatus());
                if (raw.lastTaskStatus() == null || !rawStatus.name().equals(raw.lastTaskStatus())) {
                    dirty = true;
                }

                TryonTaskStatus provisionalStatus;
                String provisionalError = null;
                if (rawStatus == TryonTaskStatus.FAILED) {
                    provisionalStatus = TryonTaskStatus.FAILED;
                    provisionalError = "历史试衣任务失败";
                } else if (rawStatus == TryonTaskStatus.CANCELLED) {
                    provisionalStatus = TryonTaskStatus.CANCELLED;
                    provisionalError = "历史试衣任务已取消";
                } else if (!thumbExists || !soloExists) {
                    provisionalStatus = TryonTaskStatus.FAILED;
                    provisionalError = !thumbExists
                            ? "服务重启自愈：原图文件缺失"
                            : "服务重启自愈：单穿试衣图不存在";
                    dirty = true;
                } else if (rawStatus == TryonTaskStatus.GENERATING_BASE) {
                    provisionalStatus = TryonTaskStatus.BASE_READY;
                    dirty = true;
                } else {
                    provisionalStatus = rawStatus;
                }

                String normalizedCreatedAt = raw.createdAt() == null ? Instant.now().toString() : raw.createdAt();
                if (raw.createdAt() == null) {
                    dirty = true;
                }

                CustomItemMeta normalizedMeta = new CustomItemMeta(
                        validItemId,
                        validGender,
                        validSlot,
                        validName,
                        validColorHex,
                        origPrice,
                        price,
                        thumbFilename,
                        normalizedCreatedAt,
                        provisionalStatus.name()
                );

                candidates.add(new RestoredCandidate(normalizedMeta, rawStatus, soloExists, provisionalStatus, provisionalError));
                itemsById.put(validItemId, new CustomItemEntry(normalizedMeta, "task_" + validItemId + "_restored"));
            } catch (TryonValidationException | IOException e) {
                log.warn("跳过非法或损坏的 wardrobe-meta 条目 {}: {}", raw.itemId(), e.getMessage());
                dirty = true;
            }
        }

        int maxDiskSeq = scanDiskMaxSequenceLocked();
        int maxObservedSeq = Math.max(maxParsedSeq, maxDiskSeq);
        int computedNextSeq = Math.max(INITIAL_SEQUENCE, Math.max(store.nextSequence(), maxObservedSeq + 1));
        if (computedNextSeq != store.nextSequence()) {
            dirty = true;
        }
        this.nextSequence = computedNextSeq;

        for (RestoredCandidate c : candidates) {
            CustomItemMeta meta = c.meta;
            String gender = meta.gender();
            String slot = meta.slot();
            String itemId = meta.itemId();
            String taskId = "task_" + itemId + "_restored";

            List<OppositeCandidate> opposites = listReadyOppositeCandidatesLocked(gender, slot, itemId);
            int expectedCombos = opposites.size();
            int existingCombos = 0;
            if (c.soloExists) {
                for (OppositeCandidate opp : opposites) {
                    String comboFile = "top".equals(slot)
                            ? (itemId + "_" + opp.itemId + ".webp")
                            : (opp.itemId + "_" + itemId + ".webp");
                    if (hasNonEmptyStorageFile(gender, comboFile)) {
                        existingCombos++;
                    }
                }
            }

            TryonTaskStatus finalStatus = c.provisionalStatus;
            String error = c.provisionalError;
            if (c.soloExists && (c.rawStatus == TryonTaskStatus.GENERATING_BASE || c.rawStatus == TryonTaskStatus.BASE_READY)) {
                if (expectedCombos > 0 && existingCombos >= expectedCombos) {
                    finalStatus = TryonTaskStatus.COMPLETED;
                } else {
                    finalStatus = TryonTaskStatus.BASE_READY;
                }
                if (finalStatus != c.rawStatus) {
                    dirty = true;
                }
            } else if (c.soloExists && c.rawStatus == TryonTaskStatus.COMPLETED) {
                finalStatus = TryonTaskStatus.COMPLETED;
            }

            int progressTotal = 1 + expectedCombos;
            int progressDone;
            if (finalStatus == TryonTaskStatus.COMPLETED) {
                progressDone = progressTotal;
            } else if (finalStatus == TryonTaskStatus.BASE_READY) {
                progressDone = Math.min(progressTotal, 1 + existingCombos);
            } else {
                progressDone = 0;
            }

            String previewUrl = c.soloExists ? runtimeAssetUrl(gender, soloFilename(itemId, slot)) : null;
            CustomItemMeta finalMeta = new CustomItemMeta(
                    meta.itemId(),
                    meta.gender(),
                    meta.slot(),
                    meta.name(),
                    meta.colorHex(),
                    meta.origPriceUsd(),
                    meta.priceUsd(),
                    meta.thumbFilename(),
                    meta.createdAt(),
                    finalStatus.name()
            );
            itemsById.put(itemId, new CustomItemEntry(finalMeta, taskId));
            tasksById.put(taskId, new TaskState(
                    taskId,
                    itemId,
                    gender,
                    slot,
                    finalStatus,
                    progressDone,
                    progressTotal,
                    previewUrl,
                    error
            ));
        }

        if (dirty) {
            try {
                persistMetaLocked();
            } catch (IOException e) {
                log.error("自愈回写 wardrobe-meta.json 失败: {}", e.getMessage(), e);
            }
        }
    }

    private void healCorruptMetaFileLocked(Path metaFile, String reason) {
        log.warn("检测到 wardrobe-meta.json 损坏或无效（{}），执行启动自愈: {}", reason, metaFile);
        backupCorruptMetaFile(metaFile);
        int maxDiskSeq = scanDiskMaxSequenceLocked();
        this.nextSequence = Math.max(INITIAL_SEQUENCE, maxDiskSeq + 1);
        try {
            persistMetaLocked();
        } catch (IOException e) {
            log.error("自愈重写干净的 wardrobe-meta.json 失败: {}", e.getMessage(), e);
        }
    }

    private static void backupCorruptMetaFile(Path metaFile) {
        if (!Files.exists(metaFile)) {
            return;
        }
        long epochMillis = System.currentTimeMillis();
        Path backup = metaFile.resolveSibling(WARDROBE_META_FILENAME + ".corrupt." + epochMillis);
        int suffix = 1;
        while (Files.exists(backup)) {
            backup = metaFile.resolveSibling(WARDROBE_META_FILENAME + ".corrupt." + epochMillis + "." + suffix);
            suffix++;
        }
        try {
            try {
                Files.move(metaFile, backup, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(metaFile, backup, StandardCopyOption.REPLACE_EXISTING);
            }
            log.warn("已备份损坏的 wardrobe-meta.json 至: {}", backup);
        } catch (IOException e) {
            log.warn("备份损坏的 wardrobe-meta.json 失败 ({}): {}", backup, e.getMessage());
        }
    }

    private int scanDiskMaxSequenceLocked() {
        int maxSeq = 0;
        for (String gender : List.of("female", "male")) {
            Path genderDir = pathValidator.resolveSafePath(storageRoot, gender);
            maxSeq = Math.max(maxSeq, scanMaxSequenceInTree(genderDir));
        }
        return maxSeq;
    }

    private static int scanMaxSequenceInTree(Path rootDir) {
        if (!Files.isDirectory(rootDir)) {
            return 0;
        }
        int maxSeq = 0;
        try (Stream<Path> stream = Files.walk(rootDir)) {
            for (Path path : (Iterable<Path>) stream::iterator) {
                if (path.equals(rootDir)) {
                    continue;
                }
                Path fileNamePath = path.getFileName();
                if (fileNamePath != null) {
                    maxSeq = Math.max(maxSeq, extractMaxCustomSequenceFromName(fileNamePath.toString()));
                }
            }
        } catch (IOException e) {
            log.warn("扫描磁盘序号目录失败 {}: {}", rootDir, e.getMessage());
        }
        return maxSeq;
    }

    private static int extractMaxCustomSequenceFromName(String name) {
        if (name == null || name.isBlank()) {
            return 0;
        }
        int maxSeq = 0;
        String[] tokens = name.split("[^A-Za-z0-9]+");
        for (String token : tokens) {
            Matcher matcher = CUSTOM_SEQ_PATTERN.matcher(token);
            if (matcher.matches()) {
                try {
                    int seq = Integer.parseInt(matcher.group(1));
                    if (seq > maxSeq) {
                        maxSeq = seq;
                    }
                } catch (NumberFormatException ignored) {
                    // 忽略超出 int 范围的数值片段
                }
            }
        }
        return maxSeq;
    }

    private static boolean isValidRestoredPrice(double orig, double price) {
        return Double.isFinite(orig)
                && Double.isFinite(price)
                && price > 0.0
                && orig >= price
                && orig <= 999999.99;
    }

    private void ensureQuotaAvailableLocked(String gender) {
        int currentCount = countCustomItemsByGenderLocked(gender);
        if (currentCount >= maxCustomItemsPerGender) {
            throw new TryonApiException(
                    HttpStatus.CONFLICT,
                    "CUSTOM_ITEM_LIMIT_EXCEEDED",
                    "该性别自定义新品已达上限（最多 " + maxCustomItemsPerGender + " 件），请先删除后再上传"
            );
        }
    }

    private int countCustomItemsByGenderLocked(String gender) {
        int count = 0;
        for (CustomItemEntry entry : itemsById.values()) {
            if (gender.equals(entry.meta.gender())) {
                count++;
            }
        }
        return count;
    }

    private List<OppositeCandidate> listReadyOppositeCandidatesLocked(String gender, String slot, String excludeItemId) {
        String oppositeSlot = "top".equals(slot) ? "bottom" : "top";
        List<OppositeCandidate> list = new ArrayList<>();

        List<String> builtinOppositeIds;
        if ("female".equals(gender)) {
            builtinOppositeIds = "bottom".equals(oppositeSlot) ? FEMALE_BUILTIN_BOTTOMS : FEMALE_BUILTIN_TOPS;
        } else {
            builtinOppositeIds = "bottom".equals(oppositeSlot) ? MALE_BUILTIN_BOTTOMS : MALE_BUILTIN_TOPS;
        }
        for (String id : builtinOppositeIds) {
            list.add(new OppositeCandidate(id, false, null));
        }

        for (CustomItemEntry entry : itemsById.values()) {
            CustomItemMeta meta = entry.meta;
            if (!gender.equals(meta.gender()) || !oppositeSlot.equals(meta.slot())) {
                continue;
            }
            if (meta.itemId().equals(excludeItemId)) {
                continue;
            }
            TaskState oppTask = entry.activeTaskId != null ? tasksById.get(entry.activeTaskId) : null;
            TryonTaskStatus oppStatus = oppTask != null ? oppTask.status : parseStatusOrFailed(meta.lastTaskStatus());
            if ((oppStatus == TryonTaskStatus.BASE_READY || oppStatus == TryonTaskStatus.COMPLETED)
                    && hasValidSoloFile(gender, meta.itemId(), meta.slot())) {
                list.add(new OppositeCandidate(meta.itemId(), true, meta.thumbFilename()));
            }
        }
        return list;
    }

    private byte[] readOppositeSoloBottomBytesLocked(String gender, OppositeCandidate opp) throws IOException {
        String soloName = "NONE_" + opp.itemId + ".webp";
        if (!opp.custom) {
            String dir = "female".equals(gender) ? "assets/tryon" : "assets/tryon-male";
            return readClassPathResourceBytes("static/" + dir + "/" + soloName);
        }
        Path soloPath = pathValidator.resolveSafePath(storageRoot, gender, soloName);
        if (!Files.isRegularFile(soloPath) || Files.size(soloPath) == 0L) {
            return null;
        }
        return Files.readAllBytes(soloPath);
    }

    private byte[] readOppositeSoloTopBytesLocked(String gender, OppositeCandidate opp) throws IOException {
        String soloName = opp.itemId + "_NONE.webp";
        if (!opp.custom) {
            String dir = "female".equals(gender) ? "assets/tryon" : "assets/tryon-male";
            return readClassPathResourceBytes("static/" + dir + "/" + soloName);
        }
        Path soloPath = pathValidator.resolveSafePath(storageRoot, gender, soloName);
        if (!Files.isRegularFile(soloPath) || Files.size(soloPath) == 0L) {
            return null;
        }
        return Files.readAllBytes(soloPath);
    }

    private byte[] readClassPathResourceBytes(String location) throws IOException {
        ClassPathResource resource = new ClassPathResource(location);
        if (!resource.exists()) {
            throw new IOException("缺失内置资源: " + location);
        }
        try (InputStream in = resource.getInputStream()) {
            return in.readAllBytes();
        }
    }

    private void updateItemMetaStatusLocked(String itemId, TryonTaskStatus status) {
        CustomItemEntry existing = itemsById.get(itemId);
        if (existing == null) {
            return;
        }
        CustomItemMeta old = existing.meta;
        CustomItemMeta updated = new CustomItemMeta(
                old.itemId(),
                old.gender(),
                old.slot(),
                old.name(),
                old.colorHex(),
                old.origPriceUsd(),
                old.priceUsd(),
                old.thumbFilename(),
                old.createdAt(),
                status.name()
        );
        itemsById.put(itemId, new CustomItemEntry(updated, existing.activeTaskId));
    }

    private int deleteItemFilesLocked(String itemId, String gender, String thumbFilename) {
        int removed = 0;

        Path thumbsDir = pathValidator.resolveSafePath(storageRoot, gender, "thumbs");
        if (thumbFilename != null && !thumbFilename.isBlank()) {
            try {
                Path exactThumb = pathValidator.resolveSafePath(storageRoot, gender, "thumbs", thumbFilename);
                if (Files.deleteIfExists(exactThumb)) {
                    removed++;
                }
            } catch (Exception e) {
                log.warn("删除缩略图失败 {}: {}", thumbFilename, e.getMessage());
            }
        }
        if (Files.isDirectory(thumbsDir)) {
            String thumbPrefix = itemId + ".";
            String tmpPrefix = "." + itemId + ".";
            try (Stream<Path> stream = Files.list(thumbsDir)) {
                List<Path> toDelete = stream
                        .filter(Files::isRegularFile)
                        .filter(p -> {
                            String name = p.getFileName().toString();
                            return name.startsWith(thumbPrefix) || name.startsWith(tmpPrefix);
                        })
                        .toList();
                for (Path p : toDelete) {
                    if (Files.deleteIfExists(p)) {
                        removed++;
                    }
                }
            } catch (IOException e) {
                log.warn("清理缩略图目录失败 {}: {}", thumbsDir, e.getMessage());
            }
        }

        Path genderDir = pathValidator.resolveSafePath(storageRoot, gender);
        if (Files.isDirectory(genderDir)) {
            try (Stream<Path> stream = Files.list(genderDir)) {
                List<Path> toDelete = stream
                        .filter(Files::isRegularFile)
                        .filter(p -> matchesItemAssetOrTemp(p.getFileName().toString(), itemId))
                        .toList();
                for (Path p : toDelete) {
                    if (Files.deleteIfExists(p)) {
                        removed++;
                    }
                }
            } catch (IOException e) {
                log.warn("清理试穿图目录失败 {}: {}", genderDir, e.getMessage());
            }
        }
        return removed;
    }

    private static boolean matchesItemAssetOrTemp(String filename, String itemId) {
        String effectiveName = filename;
        if (effectiveName.startsWith(".")) {
            int tmpIdx = effectiveName.indexOf(".tmp.");
            if (tmpIdx <= 1) {
                return false;
            }
            effectiveName = effectiveName.substring(1, tmpIdx);
        }
        if (!effectiveName.endsWith(".webp")) {
            return false;
        }
        String stem = effectiveName.substring(0, effectiveName.length() - 5);
        int sep = stem.indexOf('_');
        if (sep <= 0 || sep >= stem.length() - 1) {
            return false;
        }
        if (stem.indexOf('_', sep + 1) >= 0) {
            return false;
        }
        String left = stem.substring(0, sep);
        String right = stem.substring(sep + 1);
        return itemId.equals(left) || itemId.equals(right);
    }

    private void persistMetaLocked() throws IOException {
        List<CustomItemMeta> items = new ArrayList<>(itemsById.size());
        for (CustomItemEntry entry : itemsById.values()) {
            items.add(entry.meta);
        }
        WardrobeMetaStore store = new WardrobeMetaStore(Math.max(INITIAL_SEQUENCE, nextSequence), items);
        String json = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(store);
        Path metaFile = pathValidator.resolveSafePath(storageRoot, WARDROBE_META_FILENAME);
        atomicWriteBytes(metaFile, json.getBytes(StandardCharsets.UTF_8));
    }

    private void ensureStorageDirectories() {
        try {
            Files.createDirectories(storageRoot);
            Files.createDirectories(pathValidator.resolveSafePath(storageRoot, "female", "thumbs"));
            Files.createDirectories(pathValidator.resolveSafePath(storageRoot, "male", "thumbs"));
        } catch (IOException e) {
            throw new IllegalStateException("初始化 tryon 运行期存储目录失败: " + storageRoot, e);
        }
    }

    private boolean hasValidSoloFile(String gender, String itemId, String slot) {
        return hasNonEmptyStorageFile(gender, soloFilename(itemId, slot));
    }

    private boolean hasNonEmptyStorageFile(String gender, String filename) {
        try {
            Path p = pathValidator.resolveSafePath(storageRoot, gender, filename);
            return Files.isRegularFile(p) && Files.size(p) > 0L;
        } catch (Exception e) {
            return false;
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

    private static void deleteQuietly(Path path) {
        if (path == null) {
            return;
        }
        try {
            Files.deleteIfExists(path);
        } catch (IOException ignored) {
            // best effort cleanup
        }
    }

    private static ValidatedImage toValidatedImage(String filename, byte[] bytes) {
        String lower = filename == null ? "" : filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".png")) {
            return new ValidatedImage(bytes, ".png", "image/png");
        }
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
            return new ValidatedImage(bytes, ".jpg", "image/jpeg");
        }
        return new ValidatedImage(bytes, ".webp", "image/webp");
    }

    private static String soloFilename(String itemId, String slot) {
        return "top".equals(slot) ? (itemId + "_NONE.webp") : ("NONE_" + itemId + ".webp");
    }

    private static String runtimeAssetUrl(String gender, String filename) {
        return RUNTIME_ASSET_PREFIX + gender + "/" + filename;
    }

    private static String runtimeThumbUrl(String gender, String thumbFilename) {
        return RUNTIME_ASSET_PREFIX + gender + "/thumbs/" + thumbFilename;
    }

    private static TryonTaskStatus parseStatusOrFailed(String raw) {
        if (raw == null || raw.isBlank()) {
            return TryonTaskStatus.FAILED;
        }
        try {
            return TryonTaskStatus.valueOf(raw.trim());
        } catch (IllegalArgumentException e) {
            return TryonTaskStatus.FAILED;
        }
    }

    private static String safeErrorMessage(Throwable ex) {
        String msg = ex == null ? null : ex.getMessage();
        if (msg == null || msg.isBlank()) {
            return ex == null ? "试衣生成失败" : ex.getClass().getSimpleName();
        }
        return msg.length() > 300 ? msg.substring(0, 300) : msg;
    }

    private static String shortUuid() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    private static final class CustomItemEntry {
        final CustomItemMeta meta;
        final String activeTaskId;

        CustomItemEntry(CustomItemMeta meta, String activeTaskId) {
            this.meta = meta;
            this.activeTaskId = activeTaskId;
        }
    }

    private static final class TaskState {
        final String taskId;
        final String itemId;
        final String gender;
        final String slot;
        TryonTaskStatus status;
        int progressDone;
        int progressTotal;
        String previewUrl;
        String error;
        boolean cancelled;
        Future<?> future;

        TaskState(
                String taskId,
                String itemId,
                String gender,
                String slot,
                TryonTaskStatus status,
                int progressDone,
                int progressTotal,
                String previewUrl,
                String error) {
            this.taskId = taskId;
            this.itemId = itemId;
            this.gender = gender;
            this.slot = slot;
            this.status = status;
            this.progressDone = progressDone;
            this.progressTotal = progressTotal;
            this.previewUrl = previewUrl;
            this.error = error;
        }

        TryonTaskView toView() {
            return new TryonTaskView(
                    taskId,
                    itemId,
                    gender,
                    slot,
                    status,
                    progressDone,
                    progressTotal,
                    previewUrl,
                    error
            );
        }
    }

    private record OppositeCandidate(String itemId, boolean custom, String thumbFilename) {
    }

    private record RestoredCandidate(
            CustomItemMeta meta,
            TryonTaskStatus rawStatus,
            boolean soloExists,
            TryonTaskStatus provisionalStatus,
            String provisionalError) {
    }
}
