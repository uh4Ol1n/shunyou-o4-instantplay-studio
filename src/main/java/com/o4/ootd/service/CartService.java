// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.config.TryonExceptionHandler.TryonApiException;
import com.o4.ootd.engine.ActivityRuntime;
import com.o4.ootd.model.ActivityModels.Reward;
import com.o4.ootd.model.ActivityModels.TierConfig;
import com.o4.ootd.model.CartModels.CartCheckoutItem;
import com.o4.ootd.model.CartModels.CartCheckoutRequest;
import com.o4.ootd.model.CartModels.CartCheckoutResponse;
import com.o4.ootd.model.CartModels.CartImportMeta;
import com.o4.ootd.model.CartModels.CartItem;
import com.o4.ootd.model.CartModels.CartItemsResponse;
import com.o4.ootd.model.CartModels.CartMetaStore;
import com.o4.ootd.model.CartModels.MallCartMeta;
import com.o4.ootd.model.CatalogItem;
import com.o4.ootd.model.CommunityApiException;
import com.o4.ootd.model.TryonModels.TryonCustomItemView;
import com.o4.ootd.model.TryonModels.TryonWardrobeItem;
import com.o4.ootd.model.TryonModels.TryonWardrobeResponse;
import com.o4.ootd.model.TryonModels.ValidatedImage;
import com.o4.ootd.model.TryonModels.ValidatedPrice;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * 购物车服务：内置彩蛋/常规单品、自定义导入款（worker autocrop + Java 降级裁图）、
 * cart-meta.json 原子持久化与启动自愈，以及只读优惠券的模拟结算。
 */
@Service
public class CartService {

    private static final Logger log = LoggerFactory.getLogger(CartService.class);

    private static final int INITIAL_SEQUENCE = 201;
    private static final int TARGET_CROP_SIZE = 512;
    private static final double AUTOCROP_PADDING_RATIO = 0.06;
    private static final String CART_META_FILENAME = "cart-meta.json";
    private static final String ORDERS_FILENAME = "orders.jsonl";
    private static final String RUNTIME_CART_PREFIX = "/runtime-assets/cart/";
    private static final List<String> THUMB_EXTENSIONS = List.of(".webp", ".png", ".jpg", ".jpeg");
    private static final Pattern IMPORT_SEQ_PATTERN = Pattern.compile("^CI(\\d+)$");
    // H13 路径A：扩展男装16新款 K001-K008（下装）/T001-T008（上装），base C/M 行为不变
    private static final Pattern MALL_ITEM_PATTERN = Pattern.compile("^(C\\d{3}|M\\d{3}|K\\d{3}|T\\d{3})$");
    private static final Pattern EGG_ITEM_PATTERN = Pattern.compile("^EGG_[A-Z_]+$");
    private static final String MALL_THUMB_FEMALE_PREFIX = "assets/tryon/thumbs/";
    private static final String MALL_THUMB_MALE_PREFIX = "assets/tryon-male/thumbs/";
    private static final int MAX_REMOVED_ID_LENGTH = 64;
    private static final DateTimeFormatter ORDER_TIME_FMT = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private static final List<EggSeed> EGG_SEEDS = List.of(
            new EggSeed("EGG_F_COS_TOP", "雾蓝珍珠蕾丝胸衣", "female", "top", "C091",
                    "assets/tryon/thumbs/C091.webp", "雾蓝瓷偶 · 珍珠茶会", "C091", "C101"),
            new EggSeed("EGG_F_COS_BOTTOM", "雾蓝蕾丝六层蓬蓬裙", "female", "bottom", "C101",
                    "assets/tryon/thumbs/C101.webp", "雾蓝瓷偶 · 珍珠茶会", "C091", "C101"),
            new EggSeed("EGG_F_HERON_TOP", "月白交领冰蓝披帛上衣", "female", "top", "C111",
                    "assets/tryon/thumbs/C111.webp", "霜雪白鹭 · 绯樱雅舞", "C111", "C121"),
            new EggSeed("EGG_F_HERON_BOTTOM", "藏青樱粉流苏百褶长裙", "female", "bottom", "C121",
                    "assets/tryon/thumbs/C121.webp", "霜雪白鹭 · 绯樱雅舞", "C111", "C121"),
            new EggSeed("EGG_F_LETTER_TOP", "冰蓝金边樱粉结马甲衬衫", "female", "top", "C112",
                    "assets/tryon/thumbs/C112.webp", "花时来信 · 晴樱漫旅", "C112", "C122"),
            new EggSeed("EGG_F_LETTER_BOTTOM", "冰蓝云纹金边荷叶半裙", "female", "bottom", "C122",
                    "assets/tryon/thumbs/C122.webp", "花时来信 · 晴樱漫旅", "C112", "C122"),
            new EggSeed("EGG_M_STAGE_TOP", "黑色圆领卫衣", "male", "top", "T007",
                    "assets/tryon-male/thumbs/T007.webp", "隐藏限定 · 偶像练习生", "T007", "K008"),
            new EggSeed("EGG_M_STAGE_BOTTOM", "烟灰白背带西裤", "male", "bottom", "K008",
                    "assets/tryon-male/thumbs/K008.webp", "隐藏限定 · 偶像练习生", "T007", "K008"),
            new EggSeed("EGG_M_SUIT_TOP", "黑色单排扣西装外套", "male", "top", "T005",
                    "assets/tryon-male/thumbs/T005.webp", "午夜流金 · 摩登绅士", "T005", "K005"),
            new EggSeed("EGG_M_SUIT_BOTTOM", "炭黑高腰阔腿西裤", "male", "bottom", "K005",
                    "assets/tryon-male/thumbs/K005.webp", "午夜流金 · 摩登绅士", "T005", "K005"),
            new EggSeed("EGG_M_CAMPUS_TOP", "蓝白拼色立领运动夹克", "male", "top", "T002",
                    "assets/tryon-male/thumbs/T002.webp", "盛夏晴空 · 青春返场", "T002", "K007"),
            new EggSeed("EGG_M_CAMPUS_BOTTOM", "宝蓝色运动卫裤", "male", "bottom", "K007",
                    "assets/tryon-male/thumbs/K007.webp", "盛夏晴空 · 青春返场", "T002", "K007")
    );

    // 演示版本默认保留全部 6 套（12 件）隐藏彩蛋单品 + 男装补充 T008（上衣）与 K004（裤子），共 14 件
    private static final List<BuiltinSeed> BUILTIN_SEEDS = List.of(
            new BuiltinSeed("T008", "male", "top", "assets/tryon-male/thumbs/T008.webp"),
            new BuiltinSeed("K004", "male", "bottom", "assets/tryon-male/thumbs/K004.webp")
    );

    private final Path cartRoot;
    private final int maxItems;
    private final TryonPathValidator pathValidator;
    private final TryonWorkerClient tryonWorkerClient;
    private final DataCatalogService dataCatalogService;
    private final TryonWardrobeService tryonWardrobeService;
    private final ActivityManagerService activityManagerService;
    private final ObjectMapper objectMapper;

    private final ReentrantLock stateLock = new ReentrantLock();
    private final Map<String, CartImportMeta> importItems = new LinkedHashMap<>();
    private final Map<String, MallCartMeta> addedItems = new LinkedHashMap<>();
    private final Set<String> removedIds = new LinkedHashSet<>();
    private int nextSequence = INITIAL_SEQUENCE;
    private volatile List<CartItem> staticCartItemsCache;

    @Autowired
    public CartService(
            @Value("${o4.runtime.cart-root:runtime-data/cart}") String cartRootConfig,
            @Value("${o4.cart.max-items:30}") int maxItems,
            TryonPathValidator pathValidator,
            TryonWorkerClient tryonWorkerClient,
            DataCatalogService dataCatalogService,
            TryonWardrobeService tryonWardrobeService,
            ActivityManagerService activityManagerService,
            ObjectMapper objectMapper) {
        String rootText = (cartRootConfig == null || cartRootConfig.isBlank())
                ? "runtime-data/cart"
                : cartRootConfig.trim();
        this.cartRoot = Path.of(rootText).toAbsolutePath().normalize();
        this.maxItems = maxItems > 0 ? maxItems : 30;
        this.pathValidator = pathValidator;
        this.tryonWorkerClient = tryonWorkerClient;
        this.dataCatalogService = dataCatalogService;
        this.tryonWardrobeService = tryonWardrobeService;
        this.activityManagerService = activityManagerService;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    public void init() {
        stateLock.lock();
        try {
            Files.createDirectories(cartRoot);
            loadAndHealMetaLocked();
        } catch (IOException e) {
            throw new IllegalStateException("初始化购物车运行期存储目录失败: " + cartRoot, e);
        } finally {
            stateLock.unlock();
        }
    }

    public CartItemsResponse listCartItems(String rawGender) {
        String gender = normalizeListGender(rawGender);
        List<MallCartMeta> addedSnapshot;
        Set<String> removedSnapshot;
        List<CartImportMeta> importsSnapshot;
        stateLock.lock();
        try {
            addedSnapshot = new ArrayList<>(addedItems.values());
            removedSnapshot = new HashSet<>(removedIds);
            importsSnapshot = new ArrayList<>(importItems.values());
        } finally {
            stateLock.unlock();
        }
        addedSnapshot.sort(Comparator.comparingLong(MallCartMeta::addedAt));
        Set<String> seen = new HashSet<>();
        List<CartItem> items = new ArrayList<>();
        for (MallCartMeta meta : addedSnapshot) {
            CartItem item = resolveAddedCartItem(meta);
            if (item == null || !seen.add(item.itemId())) {
                continue;
            }
            if (genderMatches(gender, item.gender())) {
                items.add(item);
            }
        }
        for (CartItem item : staticCartItems()) {
            if (seen.contains(item.itemId()) || removedSnapshot.contains(item.itemId())) {
                continue;
            }
            seen.add(item.itemId());
            if (genderMatches(gender, item.gender())) {
                items.add(item);
            }
        }
        for (CartImportMeta meta : importsSnapshot) {
            if (!seen.add(meta.itemId())) {
                continue;
            }
            if (genderMatches(gender, meta.gender())) {
                items.add(toImportCartItem(meta));
            }
        }
        return new CartItemsResponse(items, maxItems);
    }

    public CartItem addCartItem(String rawItemId) {
        if (rawItemId == null || rawItemId.isBlank() || containsControlChar(rawItemId)) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "itemId 不能为空");
        }
        String itemId = rawItemId.trim();
        if (IMPORT_SEQ_PATTERN.matcher(itemId).matches()) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "导入款不支持加购: " + itemId);
        }
        String mappedEggId = findEggSeedIdByCatalogId(itemId);
        if (mappedEggId != null) {
            itemId = mappedEggId;
        }
        if (isEggSeedId(itemId) || isBuiltinSeedId(itemId)) {
            CartItem staticItem = findStaticCartItem(itemId);
            if (staticItem == null) {
                throw new CommunityApiException(HttpStatus.NOT_FOUND, "ITEM_NOT_FOUND", "未找到商品: " + itemId);
            }
            stateLock.lock();
            try {
                if (removedIds.remove(itemId)) {
                    try {
                        persistMetaLocked();
                    } catch (IOException e) {
                        removedIds.add(itemId);
                        throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化购物车元数据失败");
                    }
                }
            } finally {
                stateLock.unlock();
            }
            return staticItem;
        }
        if (MALL_ITEM_PATTERN.matcher(itemId).matches()) {
            Optional<CatalogItem> catalogOpt = dataCatalogService.findCatalogItem(itemId);
            if (catalogOpt.isPresent()) {
                CatalogItem catalogItem = catalogOpt.get();
                stateLock.lock();
                try {
                    return toMallCartItem(catalogItem, recordMallAddedItemLocked(itemId));
                } finally {
                    stateLock.unlock();
                }
            }
            Optional<TryonWardrobeItem> builtinOpt = findWardrobeBuiltin(itemId);
            if (builtinOpt.isEmpty()) {
                throw new CommunityApiException(HttpStatus.NOT_FOUND, "ITEM_NOT_FOUND", "未找到商品: " + itemId);
            }
            TryonWardrobeItem builtin = builtinOpt.get();
            stateLock.lock();
            try {
                return toWardrobeMallCartItem(builtin, recordMallAddedItemLocked(itemId));
            } finally {
                stateLock.unlock();
            }
        }
        throw new CommunityApiException(HttpStatus.NOT_FOUND, "ITEM_NOT_FOUND", "未找到商品: " + itemId);
    }

    public CartItemsResponse removeCartItem(String rawItemId) {
        if (rawItemId == null || rawItemId.isBlank() || containsControlChar(rawItemId)) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "itemId 不能为空");
        }
        String itemId = rawItemId.trim();
        stateLock.lock();
        try {
            if (addedItems.containsKey(itemId)) {
                MallCartMeta removed = addedItems.remove(itemId);
                try {
                    persistMetaLocked();
                } catch (IOException e) {
                    addedItems.put(itemId, removed);
                    throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化购物车元数据失败");
                }
            } else if (importItems.containsKey(itemId)) {
                CartImportMeta removed = importItems.remove(itemId);
                try {
                    persistMetaLocked();
                } catch (IOException e) {
                    importItems.put(itemId, removed);
                    throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化购物车元数据失败");
                }
                try {
                    Path thumbPath = pathValidator.resolveSafePath(cartRoot, removed.thumbFilename());
                    deleteQuietly(thumbPath);
                } catch (RuntimeException e) {
                    log.warn("删除购物车缩略图失败 {}: {}", removed.thumbFilename(), e.getMessage());
                }
            } else if (isEggSeedId(itemId) || isBuiltinSeedId(itemId)) {
                boolean added = removedIds.add(itemId);
                if (added) {
                    try {
                        persistMetaLocked();
                    } catch (IOException e) {
                        removedIds.remove(itemId);
                        throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化购物车元数据失败");
                    }
                }
            } else if (findEggSeedIdByCatalogId(itemId) != null) {
                String eggId = findEggSeedIdByCatalogId(itemId);
                boolean added = removedIds.add(eggId);
                if (added) {
                    try {
                        persistMetaLocked();
                    } catch (IOException e) {
                        removedIds.remove(eggId);
                        throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化购物车元数据失败");
                    }
                }
            } else {
                throw new CommunityApiException(HttpStatus.NOT_FOUND, "ITEM_NOT_FOUND", "未找到商品: " + itemId);
            }
        } finally {
            stateLock.unlock();
        }
        return listCartItems(null);
    }

    public CartItem importItem(
            MultipartFile file,
            String nameZh,
            String gender,
            String slot,
            String colorHex,
            String origPriceUsd,
            String priceUsd) {
        String validGender = validated(() -> pathValidator.validateGender(gender));
        String validSlot = validated(() -> pathValidator.validateSlot(slot));
        String validName = validated(() -> pathValidator.validateName(nameZh));
        String validColorHex = validated(() -> pathValidator.validateColorHex(colorHex));
        ValidatedPrice validPrice = validated(() -> pathValidator.validatePrices(origPriceUsd, priceUsd));
        ValidatedImage validImage = validated(() -> pathValidator.validateImage(file));

        stateLock.lock();
        try {
            ensureQuotaAvailableLocked();
        } finally {
            stateLock.unlock();
        }

        CropOutcome crop = cropImage(validImage);

        stateLock.lock();
        try {
            ensureQuotaAvailableLocked();
            ensureStorageDirectoryLocked();

            int seq = Math.max(INITIAL_SEQUENCE, nextSequence);
            String itemId = "CI" + seq;
            while (importItems.containsKey(itemId)) {
                seq++;
                itemId = "CI" + seq;
            }
            String thumbFilename = itemId + crop.extension();
            Path thumbPath;
            try {
                thumbPath = pathValidator.resolveSafePath(cartRoot, thumbFilename);
                atomicWriteBytes(thumbPath, crop.bytes());
            } catch (Exception e) {
                log.warn("写入购物车裁剪图失败: {}", e.getMessage());
                throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "保存购物车商品图片失败");
            }

            int prevNextSequence = nextSequence;
            nextSequence = seq + 1;
            CartImportMeta meta = new CartImportMeta(
                    itemId,
                    validName,
                    validGender,
                    validSlot,
                    validPrice.priceUsd(),
                    validPrice.origPriceUsd(),
                    validColorHex,
                    thumbFilename,
                    crop.cropMode(),
                    Instant.now().toString()
            );
            importItems.put(itemId, meta);
            try {
                persistMetaLocked();
            } catch (IOException e) {
                importItems.remove(itemId);
                nextSequence = prevNextSequence;
                deleteQuietly(thumbPath);
                throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化购物车元数据失败");
            }
            return toImportCartItem(meta);
        } finally {
            stateLock.unlock();
        }
    }

    public CartCheckoutResponse checkout(CartCheckoutRequest request) {
        if (request == null) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "请求体不能为空");
        }
        List<CartCheckoutItem> lines = request.items();
        if (lines == null || lines.isEmpty()) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "items 不能为空");
        }
        // 防滥用护栏：单次结算最多 50 行（与前端护栏一致）
        if (lines.size() > 50) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "items 最多支持 50 项");
        }

        BigDecimal origTotal = BigDecimal.ZERO;
        BigDecimal promoTotal = BigDecimal.ZERO;
        int itemCount = 0;
        List<Map<String, Object>> orderLines = new ArrayList<>(lines.size());

        for (CartCheckoutItem line : lines) {
            if (line == null || line.itemId() == null || line.itemId().isBlank()) {
                throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "itemId 不能为空");
            }
            String itemId = line.itemId().trim();
            int qty = line.qty() == null ? 1 : line.qty();
            if (qty < 1 || qty > 9) {
                throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "qty 必须在 1 到 9 之间");
            }
            ResolvedProduct product = resolveCheckoutProduct(itemId);
            BigDecimal qtyBd = BigDecimal.valueOf(qty);
            origTotal = origTotal.add(BigDecimal.valueOf(product.origPriceUsd()).multiply(qtyBd));
            promoTotal = promoTotal.add(BigDecimal.valueOf(product.priceUsd()).multiply(qtyBd));
            itemCount += qty;

            Map<String, Object> orderLine = new LinkedHashMap<>();
            orderLine.put("itemId", itemId);
            orderLine.put("qty", qty);
            orderLine.put("priceUsd", product.priceUsd());
            orderLine.put("origPriceUsd", product.origPriceUsd());
            orderLines.add(orderLine);
        }

        origTotal = origTotal.setScale(2, RoundingMode.HALF_UP);
        promoTotal = promoTotal.setScale(2, RoundingMode.HALF_UP);

        BigDecimal couponSaved = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        String couponNote = null;
        String appliedCouponId = request.appliedCouponId();
        if (appliedCouponId != null && !appliedCouponId.isBlank()) {
            Optional<TierConfig> tierOpt = findActiveCouponTier(appliedCouponId.trim());
            if (tierOpt.isPresent()) {
                TierConfig tier = tierOpt.get();
                Reward reward = tier.reward();
                if (reward != null && "coupon".equalsIgnoreCase(reward.type())) {
                    BigDecimal minSpend = reward.min_spend() == null
                            ? BigDecimal.ZERO
                            : BigDecimal.valueOf(reward.min_spend());
                    BigDecimal couponValue = BigDecimal.valueOf(Math.max(0.0, reward.value()));
                    if (promoTotal.compareTo(minSpend) >= 0) {
                        couponSaved = couponValue.min(promoTotal).setScale(2, RoundingMode.HALF_UP);
                        couponNote = minSpend.compareTo(BigDecimal.ZERO) <= 0
                                ? "无门槛已抵扣 $" + formatMoney(couponSaved)
                                : "满 " + formatMoney(minSpend) + " 可用，已抵扣 $" + formatMoney(couponSaved);
                    } else {
                        couponNote = "未达门槛（满 " + formatMoney(minSpend) + " 可用）";
                    }
                }
            }
        }

        BigDecimal finalPay = promoTotal.subtract(couponSaved).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
        double savedPct = computeSavedPct(origTotal, finalPay);
        String orderNo = "MOCK" + LocalDateTime.now().format(ORDER_TIME_FMT)
                + String.format(Locale.ROOT, "%04d", ThreadLocalRandom.current().nextInt(10000));

        CartCheckoutResponse response = new CartCheckoutResponse(
                orderNo,
                origTotal.doubleValue(),
                promoTotal.doubleValue(),
                couponSaved.doubleValue(),
                finalPay.doubleValue(),
                savedPct,
                couponNote,
                itemCount
        );
        appendOrderLog(response, request, orderLines);
        return response;
    }

    private void ensureQuotaAvailableLocked() {
        if (importItems.size() >= maxItems) {
            throw new CommunityApiException(
                    HttpStatus.CONFLICT,
                    "CART_LIMIT_EXCEEDED",
                    "购物车导入商品已达上限（最多 " + maxItems + " 件）"
            );
        }
    }

    private void ensureStorageDirectoryLocked() {
        try {
            Files.createDirectories(cartRoot);
        } catch (IOException e) {
            throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "初始化购物车存储目录失败");
        }
    }

    private Optional<TierConfig> findActiveCouponTier(String couponId) {
        ActivityRuntime runtime = activityManagerService.getActiveRuntime();
        if (runtime == null || runtime.getConfig() == null || runtime.getConfig().tiers() == null) {
            return Optional.empty();
        }
        for (TierConfig tier : runtime.getConfig().tiers()) {
            if (tier != null && couponId.equals(tier.prize_id())) {
                return Optional.of(tier);
            }
        }
        return Optional.empty();
    }

    private ResolvedProduct resolveCheckoutProduct(String itemId) {
        for (CartItem item : staticCartItems()) {
            if (itemId.equals(item.itemId())) {
                return new ResolvedProduct(item.priceUsd(), item.origPriceUsd());
            }
        }
        CartImportMeta importMeta;
        stateLock.lock();
        try {
            importMeta = importItems.get(itemId);
        } finally {
            stateLock.unlock();
        }
        if (importMeta != null) {
            return new ResolvedProduct(importMeta.priceUsd(), importMeta.origPriceUsd());
        }
        Optional<CatalogItem> catalogOpt = dataCatalogService.findCatalogItem(itemId);
        if (catalogOpt.isPresent()) {
            CatalogItem catalogItem = catalogOpt.get();
            return new ResolvedProduct(catalogItem.priceUsd(), catalogItem.origPriceUsd());
        }
        Optional<TryonWardrobeItem> builtinOpt = findWardrobeBuiltin(itemId);
        if (builtinOpt.isPresent()) {
            TryonWardrobeItem builtin = builtinOpt.get();
            return new ResolvedProduct(builtin.priceUsd(), builtin.origPriceUsd());
        }
        for (String gender : List.of("female", "male")) {
            TryonWardrobeResponse wardrobe = tryonWardrobeService.getWardrobe(gender);
            for (TryonCustomItemView custom : wardrobe.customItems()) {
                if (itemId.equals(custom.itemId())) {
                    return new ResolvedProduct(custom.priceUsd(), custom.origPriceUsd());
                }
            }
        }
        throw new CommunityApiException(HttpStatus.NOT_FOUND, "ITEM_NOT_FOUND", "未找到商品: " + itemId);
    }

    private List<CartItem> staticCartItems() {
        List<CartItem> cached = staticCartItemsCache;
        if (cached != null) {
            return cached;
        }
        synchronized (this) {
            cached = staticCartItemsCache;
            if (cached == null) {
                cached = buildStaticCartItems();
                staticCartItemsCache = cached;
            }
            return cached;
        }
    }

    private List<CartItem> buildStaticCartItems() {
        List<CartItem> items = new ArrayList<>(EGG_SEEDS.size() + BUILTIN_SEEDS.size());
        for (EggSeed seed : EGG_SEEDS) {
            BaseMeta meta = resolveBaseMetadata(seed.catalogId());
            items.add(new CartItem(
                    seed.itemId(),
                    seed.nameZh(),
                    seed.gender(),
                    seed.slot(),
                    meta.priceUsd(),
                    meta.origPriceUsd(),
                    meta.colorHex(),
                    seed.thumbUrl(),
                    true,
                    seed.eggTag(),
                    false,
                    false,
                    "egg",
                    seed.equipTopId(),
                    seed.equipBottomId(),
                    null
            ));
        }
        for (BuiltinSeed seed : BUILTIN_SEEDS) {
            BaseMeta meta = resolveBaseMetadata(seed.itemId());
            items.add(new CartItem(
                    seed.itemId(),
                    meta.nameZh(),
                    seed.gender(),
                    seed.slot(),
                    meta.priceUsd(),
                    meta.origPriceUsd(),
                    meta.colorHex(),
                    seed.thumbUrl(),
                    false,
                    null,
                    false,
                    false,
                    "builtin",
                    null,
                    null,
                    null
            ));
        }
        return List.copyOf(items);
    }

    private BaseMeta resolveBaseMetadata(String catalogId) {
        Optional<CatalogItem> catalogOpt = dataCatalogService.findCatalogItem(catalogId);
        if (catalogOpt.isPresent()) {
            CatalogItem item = catalogOpt.get();
            return new BaseMeta(item.nameZh(), item.origPriceUsd(), item.priceUsd(), item.colorHex());
        }
        Optional<TryonWardrobeItem> wardrobeOpt = findWardrobeBuiltin(catalogId);
        if (wardrobeOpt.isPresent()) {
            TryonWardrobeItem item = wardrobeOpt.get();
            return new BaseMeta(item.nameZh(), item.origPriceUsd(), item.priceUsd(), item.colorHex());
        }
        throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "CATALOG_MISSING",
                "缺失内置商品元数据: " + catalogId);
    }

    private Optional<TryonWardrobeItem> findWardrobeBuiltin(String itemId) {
        if (itemId == null || itemId.isBlank()) {
            return Optional.empty();
        }
        for (String gender : List.of("female", "male")) {
            TryonWardrobeResponse wardrobe = tryonWardrobeService.getWardrobe(gender);
            for (TryonWardrobeItem item : wardrobe.tops()) {
                if (itemId.equals(item.itemId()) && !item.custom()) {
                    return Optional.of(item);
                }
            }
            for (TryonWardrobeItem item : wardrobe.bottoms()) {
                if (itemId.equals(item.itemId()) && !item.custom()) {
                    return Optional.of(item);
                }
            }
        }
        return Optional.empty();
    }

    private CartItem toImportCartItem(CartImportMeta meta) {
        return new CartItem(
                meta.itemId(),
                meta.nameZh(),
                meta.gender(),
                meta.slot(),
                meta.priceUsd(),
                meta.origPriceUsd(),
                meta.colorHex(),
                RUNTIME_CART_PREFIX + meta.thumbFilename(),
                false,
                null,
                true,
                true,
                "import",
                null,
                null,
                meta.cropMode(),
                parseEpochMillis(meta.createdAt())
        );
    }

    private long recordMallAddedItemLocked(String itemId) {
        MallCartMeta existing = addedItems.get(itemId);
        if (existing != null) {
            return existing.addedAt();
        }
        MallCartMeta created = new MallCartMeta(itemId, System.currentTimeMillis());
        addedItems.put(itemId, created);
        try {
            persistMetaLocked();
        } catch (IOException e) {
            addedItems.remove(itemId);
            throw new CommunityApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR", "持久化购物车元数据失败");
        }
        return created.addedAt();
    }

    private CartItem toMallCartItem(CatalogItem catalogItem, long addedAt) {
        String gender = resolveCatalogGender(catalogItem);
        String thumbUrl = ("male".equals(gender) ? MALL_THUMB_MALE_PREFIX : MALL_THUMB_FEMALE_PREFIX)
                + catalogItem.itemId() + ".webp";
        return new CartItem(
                catalogItem.itemId(),
                catalogItem.nameZh(),
                gender,
                normalizeCatalogSlot(catalogItem.slot()),
                catalogItem.priceUsd(),
                catalogItem.origPriceUsd(),
                catalogItem.colorHex(),
                thumbUrl,
                false,
                null,
                false,
                false,
                "mall",
                null,
                null,
                null,
                addedAt
        );
    }

    private CartItem toWardrobeMallCartItem(TryonWardrobeItem builtin, long addedAt) {
        String gender = builtin.gender() == null ? "" : builtin.gender().trim().toLowerCase(Locale.ROOT);
        String thumbUrl = builtin.thumbUrl();
        if (thumbUrl == null || thumbUrl.isBlank()) {
            thumbUrl = ("male".equals(gender) ? MALL_THUMB_MALE_PREFIX : MALL_THUMB_FEMALE_PREFIX)
                    + builtin.itemId() + ".webp";
        }
        return new CartItem(
                builtin.itemId(),
                builtin.nameZh(),
                gender,
                normalizeCatalogSlot(builtin.slot()),
                builtin.priceUsd(),
                builtin.origPriceUsd(),
                builtin.colorHex(),
                thumbUrl,
                false,
                null,
                false,
                false,
                "mall",
                null,
                null,
                null,
                addedAt
        );
    }

    private CartItem resolveAddedCartItem(MallCartMeta meta) {
        if (meta == null || meta.itemId() == null) {
            return null;
        }
        String itemId = meta.itemId();
        if (isEggSeedId(itemId) || isBuiltinSeedId(itemId)) {
            return findStaticCartItem(itemId);
        }
        Optional<CatalogItem> catalogOpt = dataCatalogService.findCatalogItem(itemId);
        if (catalogOpt.isPresent()) {
            return toMallCartItem(catalogOpt.get(), meta.addedAt());
        }
        Optional<TryonWardrobeItem> builtinOpt = findWardrobeBuiltin(itemId);
        if (builtinOpt.isPresent()) {
            return toWardrobeMallCartItem(builtinOpt.get(), meta.addedAt());
        }
        return null;
    }

    private boolean isEggSeedId(String itemId) {
        if (itemId == null) {
            return false;
        }
        for (EggSeed seed : EGG_SEEDS) {
            if (itemId.equals(seed.itemId())) {
                return true;
            }
        }
        return false;
    }

    private String findEggSeedIdByCatalogId(String itemId) {
        if (itemId == null) {
            return null;
        }
        for (EggSeed seed : EGG_SEEDS) {
            if (itemId.equals(seed.catalogId())) {
                return seed.itemId();
            }
        }
        return null;
    }

    private boolean isBuiltinSeedId(String itemId) {
        if (itemId == null) {
            return false;
        }
        for (BuiltinSeed seed : BUILTIN_SEEDS) {
            if (itemId.equals(seed.itemId())) {
                return true;
            }
        }
        return false;
    }

    private boolean isResolvableAddedItemId(String itemId) {
        if (itemId == null) {
            return false;
        }
        if (EGG_ITEM_PATTERN.matcher(itemId).matches()) {
            return isEggSeedId(itemId);
        }
        if (MALL_ITEM_PATTERN.matcher(itemId).matches()) {
            return isBuiltinSeedId(itemId)
                    || dataCatalogService.findCatalogItem(itemId).isPresent()
                    || findWardrobeBuiltin(itemId).isPresent();
        }
        return false;
    }

    private CartItem findStaticCartItem(String itemId) {
        for (CartItem item : staticCartItems()) {
            if (item.itemId().equals(itemId)) {
                return item;
            }
        }
        return null;
    }

    private static String resolveCatalogGender(CatalogItem item) {
        if (item.itemId() != null && item.itemId().startsWith("M")) {
            return "male";
        }
        String category = item.category();
        if (category != null && category.contains("男装")) {
            return "male";
        }
        String nameZh = item.nameZh();
        if (nameZh != null && nameZh.contains("男童")) {
            return "male";
        }
        return "female";
    }

    private static String normalizeCatalogSlot(String slot) {
        return slot == null ? "" : slot.trim().toLowerCase(Locale.ROOT);
    }

    private static boolean genderMatches(String gender, String itemGender) {
        return "all".equals(gender) || gender.equals(itemGender);
    }

    private static Long parseEpochMillis(String rawCreatedAt) {
        if (rawCreatedAt == null || rawCreatedAt.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(rawCreatedAt.trim()).toEpochMilli();
        } catch (Exception ignored) {
            try {
                return OffsetDateTime.parse(rawCreatedAt.trim()).toInstant().toEpochMilli();
            } catch (Exception ignoredAgain) {
                return null;
            }
        }
    }

    private static boolean containsControlChar(String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c < 0x20 || c == 0x7F) {
                return true;
            }
        }
        return false;
    }

    private CropOutcome cropImage(ValidatedImage image) {
        try {
            byte[] cropped = tryonWorkerClient.autocrop(image, AUTOCROP_PADDING_RATIO, TARGET_CROP_SIZE);
            ValidatedImage validatedCrop = pathValidator.validateImageBytes(cropped);
            if (".webp".equals(validatedCrop.extension())) {
                return new CropOutcome(validatedCrop.bytes(), ".webp", "worker");
            }
            log.warn("worker autocrop 返回非 WebP 结果 ({}), 降级到 Java 裁图", validatedCrop.extension());
        } catch (TryonApiException e) {
            log.warn("worker autocrop 不可用 ({}: {})，降级到 Java 裁图", e.getCode(), e.getMessage());
        } catch (RuntimeException e) {
            log.warn("worker autocrop 异常 ({})，降级到 Java 裁图", e.getMessage());
        }
        return javaFallbackCrop(image);
    }

    private CropOutcome javaFallbackCrop(ValidatedImage image) {
        try {
            byte[] png = javaFallbackCropToPng(image.bytes());
            return new CropOutcome(png, ".png", "java-fallback");
        } catch (Exception e) {
            log.warn("Java 降级裁图失败，回退保存原图: {}", e.getMessage());
            return new CropOutcome(image.bytes(), image.extension(), "java-fallback");
        }
    }

    /**
     * Java 降级裁图：解码 → 扫描四边近白/透明背景裁掉外圈 → 紧裁前景 bbox →
     * 等比缩放居中贴入 512×512 透明画布 → alpha==0 置零 RGB → 写 PNG。
     */
    private static byte[] javaFallbackCropToPng(byte[] imageBytes) throws IOException {
        BufferedImage source = ImageIO.read(new ByteArrayInputStream(imageBytes));
        if (source == null || source.getWidth() <= 0 || source.getHeight() <= 0) {
            throw new IOException("无法解码图片");
        }
        int width = source.getWidth();
        int height = source.getHeight();
        BufferedImage argb = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        Graphics2D sourceGraphics = argb.createGraphics();
        sourceGraphics.drawImage(source, 0, 0, null);
        sourceGraphics.dispose();
        int[] pixels = argb.getRGB(0, 0, width, height, null, 0, width);

        int top = 0;
        int bottom = height - 1;
        int left = 0;
        int right = width - 1;
        while (top <= bottom && isRowBackground(pixels, width, top, left, right)) {
            top++;
        }
        while (bottom >= top && isRowBackground(pixels, width, bottom, left, right)) {
            bottom--;
        }
        while (left <= right && isColBackground(pixels, width, left, top, bottom)) {
            left++;
        }
        while (right >= left && isColBackground(pixels, width, right, top, bottom)) {
            right--;
        }
        if (top > bottom || left > right) {
            top = 0;
            bottom = height - 1;
            left = 0;
            right = width - 1;
        }

        int fgMinX = Integer.MAX_VALUE;
        int fgMinY = Integer.MAX_VALUE;
        int fgMaxX = -1;
        int fgMaxY = -1;
        for (int y = top; y <= bottom; y++) {
            for (int x = left; x <= right; x++) {
                if (!isBackgroundPixel(pixels[y * width + x])) {
                    if (x < fgMinX) {
                        fgMinX = x;
                    }
                    if (x > fgMaxX) {
                        fgMaxX = x;
                    }
                    if (y < fgMinY) {
                        fgMinY = y;
                    }
                    if (y > fgMaxY) {
                        fgMaxY = y;
                    }
                }
            }
        }
        int cropX;
        int cropY;
        int cropW;
        int cropH;
        if (fgMaxX < fgMinX || fgMaxY < fgMinY) {
            cropX = left;
            cropY = top;
            cropW = right - left + 1;
            cropH = bottom - top + 1;
        } else {
            cropX = fgMinX;
            cropY = fgMinY;
            cropW = fgMaxX - fgMinX + 1;
            cropH = fgMaxY - fgMinY + 1;
        }

        double scale = Math.min((double) TARGET_CROP_SIZE / cropW, (double) TARGET_CROP_SIZE / cropH);
        int drawW = Math.max(1, (int) Math.round(cropW * scale));
        int drawH = Math.max(1, (int) Math.round(cropH * scale));
        int offsetX = (TARGET_CROP_SIZE - drawW) / 2;
        int offsetY = (TARGET_CROP_SIZE - drawH) / 2;

        BufferedImage canvas = new BufferedImage(TARGET_CROP_SIZE, TARGET_CROP_SIZE, BufferedImage.TYPE_INT_ARGB);
        Graphics2D canvasGraphics = canvas.createGraphics();
        canvasGraphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        canvasGraphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        canvasGraphics.drawImage(argb.getSubimage(cropX, cropY, cropW, cropH), offsetX, offsetY, drawW, drawH, null);
        canvasGraphics.dispose();

        int[] canvasPixels = canvas.getRGB(0, 0, TARGET_CROP_SIZE, TARGET_CROP_SIZE, null, 0, TARGET_CROP_SIZE);
        for (int i = 0; i < canvasPixels.length; i++) {
            if ((canvasPixels[i] & 0xFF000000) == 0) {
                canvasPixels[i] = 0;
            }
        }
        canvas.setRGB(0, 0, TARGET_CROP_SIZE, TARGET_CROP_SIZE, canvasPixels, 0, TARGET_CROP_SIZE);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (!ImageIO.write(canvas, "png", out)) {
            throw new IOException("PNG 编码失败");
        }
        return out.toByteArray();
    }

    private static boolean isRowBackground(int[] pixels, int width, int y, int left, int right) {
        for (int x = left; x <= right; x++) {
            if (!isBackgroundPixel(pixels[y * width + x])) {
                return false;
            }
        }
        return true;
    }

    private static boolean isColBackground(int[] pixels, int width, int x, int top, int bottom) {
        for (int y = top; y <= bottom; y++) {
            if (!isBackgroundPixel(pixels[y * width + x])) {
                return false;
            }
        }
        return true;
    }

    private static boolean isBackgroundPixel(int argb) {
        int alpha = (argb >>> 24) & 0xFF;
        if (alpha == 0) {
            return true;
        }
        int r = (argb >> 16) & 0xFF;
        int g = (argb >> 8) & 0xFF;
        int b = argb & 0xFF;
        return r >= 235 && g >= 235 && b >= 235;
    }

    private void loadAndHealMetaLocked() {
        importItems.clear();
        addedItems.clear();
        removedIds.clear();
        Path metaFile = pathValidator.resolveSafePath(cartRoot, CART_META_FILENAME);
        if (!Files.isRegularFile(metaFile)) {
            this.nextSequence = Math.max(INITIAL_SEQUENCE, scanDiskMaxSequenceLocked() + 1);
            return;
        }

        CartMetaStore store;
        try {
            if (Files.size(metaFile) == 0L) {
                healCorruptMetaFileLocked(metaFile, "内容为空白");
                return;
            }
            String json = Files.readString(metaFile, StandardCharsets.UTF_8);
            if (json == null || json.isBlank()) {
                healCorruptMetaFileLocked(metaFile, "内容为空白");
                return;
            }
            store = objectMapper.readValue(json, CartMetaStore.class);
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
        for (CartImportMeta raw : store.items()) {
            if (raw == null) {
                dirty = true;
                continue;
            }
            try {
                String validItemId = pathValidator.validateItemId(raw.itemId());
                Matcher seqMatcher = IMPORT_SEQ_PATTERN.matcher(validItemId);
                if (!seqMatcher.matches()) {
                    dirty = true;
                    continue;
                }
                String validGender = pathValidator.validateGender(raw.gender());
                String validSlot = pathValidator.validateSlot(raw.slot());
                String validName = pathValidator.validateName(raw.nameZh());
                String validColorHex = pathValidator.validateColorHex(raw.colorHex());

                double origPrice = raw.origPriceUsd();
                double price = raw.priceUsd();
                if (!isValidPrice(origPrice, price)) {
                    log.warn("cart-meta 条目 {} 价格非法 ({} / {})，已规范回退默认值",
                            validItemId, origPrice, price);
                    origPrice = TryonPathValidator.DEFAULT_ORIG_PRICE_USD.doubleValue();
                    price = TryonPathValidator.DEFAULT_PRICE_USD.doubleValue();
                    dirty = true;
                }

                String thumbFilename = raw.thumbFilename();
                if (!isAllowedThumbFilename(validItemId, thumbFilename)) {
                    log.warn("跳过缩略图文件名非法的 cart-meta 条目 {}: {}", validItemId, thumbFilename);
                    dirty = true;
                    continue;
                }
                Path thumbPath = pathValidator.resolveSafePath(cartRoot, thumbFilename);
                if (!Files.isRegularFile(thumbPath) || Files.size(thumbPath) <= 0L) {
                    log.warn("跳过图片文件缺失的 cart-meta 条目 {}: {}", validItemId, thumbFilename);
                    dirty = true;
                    continue;
                }

                String cropMode = raw.cropMode();
                if (!"worker".equals(cropMode) && !"java-fallback".equals(cropMode)) {
                    cropMode = "java-fallback";
                    dirty = true;
                }
                String createdAt = raw.createdAt() == null ? Instant.now().toString() : raw.createdAt();
                if (raw.createdAt() == null) {
                    dirty = true;
                }
                if (importItems.containsKey(validItemId)) {
                    dirty = true;
                    continue;
                }

                try {
                    int seqVal = Integer.parseInt(seqMatcher.group(1));
                    if (seqVal > maxParsedSeq) {
                        maxParsedSeq = seqVal;
                    }
                } catch (NumberFormatException ignored) {
                    // 超出 int 范围的序号不参与数值递增
                }

                importItems.put(validItemId, new CartImportMeta(
                        validItemId,
                        validName,
                        validGender,
                        validSlot,
                        price,
                        origPrice,
                        validColorHex,
                        thumbFilename,
                        cropMode,
                        createdAt
                ));
            } catch (Exception e) {
                log.warn("跳过非法或损坏的 cart-meta 条目 {}: {}", raw.itemId(), e.getMessage());
                dirty = true;
            }
        }

        Set<String> healedAddedIds = new LinkedHashSet<>();
        for (MallCartMeta raw : store.addedItems()) {
            if (raw == null) {
                dirty = true;
                continue;
            }
            String itemId = raw.itemId();
            if (itemId == null || !isResolvableAddedItemId(itemId)) {
                log.warn("跳过非法或不可解析的 addedItems 条目: {}", itemId);
                dirty = true;
                continue;
            }
            if (!healedAddedIds.add(itemId)) {
                dirty = true;
                continue;
            }
            addedItems.put(itemId, new MallCartMeta(itemId, raw.addedAt()));
        }
        if (healedAddedIds.size() != store.addedItems().size()) {
            dirty = true;
        }

        Set<String> healedRemovedIds = new LinkedHashSet<>();
        for (String raw : store.removedIds()) {
            if (raw == null || raw.length() > MAX_REMOVED_ID_LENGTH) {
                dirty = true;
                continue;
            }
            if (!healedRemovedIds.add(raw)) {
                dirty = true;
                continue;
            }
        }
        if (healedRemovedIds.size() != store.removedIds().size()) {
            dirty = true;
        }
        removedIds.addAll(healedRemovedIds);

        int maxObservedSeq = Math.max(maxParsedSeq, scanDiskMaxSequenceLocked());
        int computedNextSeq = Math.max(INITIAL_SEQUENCE, Math.max(store.nextSequence(), maxObservedSeq + 1));
        if (computedNextSeq != store.nextSequence()) {
            dirty = true;
        }
        this.nextSequence = computedNextSeq;

        if (dirty) {
            try {
                persistMetaLocked();
            } catch (IOException e) {
                log.error("自愈回写 cart-meta.json 失败: {}", e.getMessage(), e);
            }
        }
    }

    private void healCorruptMetaFileLocked(Path metaFile, String reason) {
        log.warn("检测到 cart-meta.json 损坏或无效（{}），执行启动自愈: {}", reason, metaFile);
        backupCorruptMetaFile(metaFile);
        this.nextSequence = Math.max(INITIAL_SEQUENCE, scanDiskMaxSequenceLocked() + 1);
        try {
            persistMetaLocked();
        } catch (IOException e) {
            log.error("自愈重写干净的 cart-meta.json 失败: {}", e.getMessage(), e);
        }
    }

    private static void backupCorruptMetaFile(Path metaFile) {
        if (!Files.exists(metaFile)) {
            return;
        }
        long epochMillis = System.currentTimeMillis();
        Path backup = metaFile.resolveSibling(CART_META_FILENAME + ".corrupt." + epochMillis);
        int suffix = 1;
        while (Files.exists(backup)) {
            backup = metaFile.resolveSibling(CART_META_FILENAME + ".corrupt." + epochMillis + "." + suffix);
            suffix++;
        }
        try {
            try {
                Files.move(metaFile, backup, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(metaFile, backup, StandardCopyOption.REPLACE_EXISTING);
            }
            log.warn("已备份损坏的 cart-meta.json 至: {}", backup);
        } catch (IOException e) {
            log.warn("备份损坏的 cart-meta.json 失败 ({}): {}", backup, e.getMessage());
        }
    }

    private int scanDiskMaxSequenceLocked() {
        if (!Files.isDirectory(cartRoot)) {
            return 0;
        }
        int maxSeq = 0;
        try (Stream<Path> stream = Files.list(cartRoot)) {
            for (Path path : (Iterable<Path>) stream::iterator) {
                if (!Files.isRegularFile(path)) {
                    continue;
                }
                String name = path.getFileName().toString();
                String lowerName = name.toLowerCase(Locale.ROOT);
                String stem = null;
                for (String ext : THUMB_EXTENSIONS) {
                    if (lowerName.endsWith(ext)) {
                        stem = name.substring(0, name.length() - ext.length());
                        break;
                    }
                }
                if (stem == null) {
                    continue;
                }
                Matcher matcher = IMPORT_SEQ_PATTERN.matcher(stem);
                if (matcher.matches()) {
                    try {
                        int seq = Integer.parseInt(matcher.group(1));
                        if (seq > maxSeq) {
                            maxSeq = seq;
                        }
                    } catch (NumberFormatException ignored) {
                        // 忽略超出 int 范围的序号
                    }
                }
            }
        } catch (IOException e) {
            log.warn("扫描购物车目录序号失败 {}: {}", cartRoot, e.getMessage());
        }
        return maxSeq;
    }

    private void persistMetaLocked() throws IOException {
        CartMetaStore store = new CartMetaStore(
                Math.max(INITIAL_SEQUENCE, nextSequence),
                new ArrayList<>(importItems.values()),
                new ArrayList<>(addedItems.values()),
                new ArrayList<>(removedIds)
        );
        String json = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(store);
        Path metaFile = pathValidator.resolveSafePath(cartRoot, CART_META_FILENAME);
        atomicWriteBytes(metaFile, json.getBytes(StandardCharsets.UTF_8));
    }

    private void appendOrderLog(
            CartCheckoutResponse response,
            CartCheckoutRequest request,
            List<Map<String, Object>> lines) {
        try {
            Files.createDirectories(cartRoot);
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("orderNo", response.orderNo());
            entry.put("userId", request.userId());
            entry.put("appliedCouponId", request.appliedCouponId());
            entry.put("items", lines);
            entry.put("itemCount", response.itemCount());
            entry.put("origTotalUsd", response.origTotalUsd());
            entry.put("promoTotalUsd", response.promoTotalUsd());
            entry.put("couponSavedUsd", response.couponSavedUsd());
            entry.put("finalPayUsd", response.finalPayUsd());
            entry.put("savedPct", response.savedPct());
            entry.put("couponNote", response.couponNote());
            entry.put("createdAt", Instant.now().toString());
            String line = objectMapper.writeValueAsString(entry);
            Path ordersFile = pathValidator.resolveSafePath(cartRoot, ORDERS_FILENAME);
            Files.writeString(ordersFile, line + System.lineSeparator(), StandardCharsets.UTF_8,
                    StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (Exception e) {
            log.warn("追加购物车模拟结算订单日志失败（best-effort）: {}", e.getMessage());
        }
    }

    private static String normalizeListGender(String raw) {
        if (raw == null || raw.isBlank()) {
            return "all";
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        if (!"all".equals(normalized) && !"female".equals(normalized) && !"male".equals(normalized)) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_GENDER", "gender 必须为 female、male 或 all");
        }
        return normalized;
    }

    private static double computeSavedPct(BigDecimal origTotal, BigDecimal finalPay) {
        if (origTotal == null || origTotal.compareTo(BigDecimal.ZERO) <= 0) {
            return 0.0;
        }
        return origTotal.subtract(finalPay)
                .multiply(BigDecimal.valueOf(100))
                .divide(origTotal, 1, RoundingMode.HALF_UP)
                .doubleValue();
    }

    private static String formatMoney(BigDecimal amount) {
        if (amount == null) {
            return "0";
        }
        BigDecimal stripped = amount.stripTrailingZeros();
        if (stripped.compareTo(BigDecimal.ZERO) == 0) {
            return "0";
        }
        return stripped.toPlainString();
    }

    /**
     * 按 meta.thumbFilename 精确匹配条目文件名，兼容 Java 降级保存原图可能产生的 .jpg/.jpeg。
     */
    private static boolean isAllowedThumbFilename(String itemId, String thumbFilename) {
        if (itemId == null || thumbFilename == null) {
            return false;
        }
        String lowerFilename = thumbFilename.toLowerCase(Locale.ROOT);
        String lowerItemId = itemId.toLowerCase(Locale.ROOT);
        for (String ext : THUMB_EXTENSIONS) {
            if (lowerFilename.equals(lowerItemId + ext)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isValidPrice(double orig, double price) {
        return Double.isFinite(orig)
                && Double.isFinite(price)
                && price > 0.0
                && orig >= price
                && orig <= 999999.99;
    }

    private static <T> T validated(ValidationSupplier<T> supplier) {
        try {
            return supplier.get();
        } catch (TryonApiException ex) {
            throw new CommunityApiException(ex.getStatus(), ex.getCode(), ex.getMessage());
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

    private static String shortUuid() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    @FunctionalInterface
    private interface ValidationSupplier<T> {
        T get();
    }

    private record BaseMeta(
            String nameZh,
            double origPriceUsd,
            double priceUsd,
            String colorHex
    ) {
    }

    private record EggSeed(
            String itemId,
            String nameZh,
            String gender,
            String slot,
            String catalogId,
            String thumbUrl,
            String eggTag,
            String equipTopId,
            String equipBottomId
    ) {
    }

    private record BuiltinSeed(
            String itemId,
            String gender,
            String slot,
            String thumbUrl
    ) {
    }

    private record CropOutcome(
            byte[] bytes,
            String extension,
            String cropMode
    ) {
    }

    private record ResolvedProduct(
            double priceUsd,
            double origPriceUsd
    ) {
    }
}
