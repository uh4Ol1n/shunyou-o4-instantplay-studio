// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.config.TryonExceptionHandler.TryonValidationException;
import com.o4.ootd.model.TryonModels.ValidatedImage;
import com.o4.ootd.model.TryonModels.ValidatedPrice;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Tryon 参数白名单、价格推导、真实图片魔数/结构验证及路径穿越防御。
 */
@Service
public class TryonPathValidator {

    public static final int MAX_IMAGE_BYTES = 5 * 1024 * 1024;
    public static final String DEFAULT_COLOR_HEX = "#3A4659";
    public static final BigDecimal DEFAULT_ORIG_PRICE_USD = new BigDecimal("39.99");
    public static final BigDecimal DEFAULT_PRICE_USD = new BigDecimal("27.99");

    private static final BigDecimal MAX_REASONABLE_PRICE_USD = new BigDecimal("999999.99");
    private static final Pattern ITEM_ID_RE = Pattern.compile("^[A-Za-z0-9_-]{1,32}$");
    private static final Pattern TASK_ID_RE = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");
    private static final Pattern COLOR_HEX_RE = Pattern.compile("^#[0-9A-Fa-f]{6}$");
    private static final Pattern DECIMAL_PRICE_RE = Pattern.compile("^[+-]?\\d+(?:\\.\\d+)?$");

    public String validateGender(String raw) {
        if (raw == null || containsAsciiControlChar(raw) || raw.isBlank()) {
            throw new TryonValidationException("INVALID_GENDER", "gender 必须为 female 或 male");
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        if (!"female".equals(normalized) && !"male".equals(normalized)) {
            throw new TryonValidationException("INVALID_GENDER", "gender 必须为 female 或 male");
        }
        return normalized;
    }

    public String validateSlot(String raw) {
        if (raw == null || containsAsciiControlChar(raw) || raw.isBlank()) {
            throw new TryonValidationException("INVALID_SLOT", "slot 必须为 top 或 bottom");
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        if (!"top".equals(normalized) && !"bottom".equals(normalized)) {
            throw new TryonValidationException("INVALID_SLOT", "slot 必须为 top 或 bottom");
        }
        return normalized;
    }

    public String validateItemId(String raw) {
        if (raw == null || !ITEM_ID_RE.matcher(raw).matches()) {
            throw new TryonValidationException("INVALID_PARAM", "itemId 格式非法，仅允许 1-32 位字母数字下划线或连字符");
        }
        return raw;
    }

    public String validateTaskId(String raw) {
        if (raw == null || !TASK_ID_RE.matcher(raw).matches()) {
            throw new TryonValidationException("INVALID_PARAM", "taskId 格式非法，仅允许 1-64 位字母数字下划线或连字符");
        }
        return raw;
    }

    public String validateName(String raw) {
        if (raw == null) {
            throw new TryonValidationException("INVALID_PARAM", "商品名称不能为空");
        }
        if (containsAsciiControlChar(raw)) {
            throw new TryonValidationException("INVALID_PARAM", "商品名称不能包含控制字符");
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > 60) {
            throw new TryonValidationException("INVALID_PARAM", "商品名称长度必须在 1 到 60 个字符之间");
        }
        return trimmed;
    }

    public String validateColorHex(String raw) {
        if (raw == null) {
            return DEFAULT_COLOR_HEX;
        }
        if (containsAsciiControlChar(raw)) {
            throw new TryonValidationException("INVALID_PARAM", "colorHex 必须符合 #RRGGBB 格式");
        }
        if (raw.isBlank()) {
            return DEFAULT_COLOR_HEX;
        }
        String trimmed = raw.trim();
        if (!COLOR_HEX_RE.matcher(trimmed).matches()) {
            throw new TryonValidationException("INVALID_PARAM", "colorHex 必须符合 #RRGGBB 格式");
        }
        return trimmed.toUpperCase(Locale.ROOT);
    }

    public ValidatedPrice validatePrices(String rawOrigPrice, String rawPrice) {
        if (rawOrigPrice != null && containsAsciiControlChar(rawOrigPrice)) {
            throw new TryonValidationException("INVALID_PRICE", "origPriceUsd 必须是合法正数");
        }
        if (rawPrice != null && containsAsciiControlChar(rawPrice)) {
            throw new TryonValidationException("INVALID_PRICE", "priceUsd 必须是合法正数");
        }
        boolean hasOrig = rawOrigPrice != null && !rawOrigPrice.isBlank();
        boolean hasPrice = rawPrice != null && !rawPrice.isBlank();
        if (!hasOrig && !hasPrice) {
            return new ValidatedPrice(DEFAULT_ORIG_PRICE_USD.doubleValue(), DEFAULT_PRICE_USD.doubleValue());
        }

        BigDecimal orig;
        BigDecimal price;
        if (hasOrig && hasPrice) {
            orig = parsePositivePrice(rawOrigPrice, "origPriceUsd");
            price = parsePositivePrice(rawPrice, "priceUsd");
        } else if (hasOrig) {
            orig = parsePositivePrice(rawOrigPrice, "origPriceUsd");
            price = orig.min(DEFAULT_PRICE_USD);
        } else {
            price = parsePositivePrice(rawPrice, "priceUsd");
            orig = DEFAULT_ORIG_PRICE_USD;
        }

        if (orig.compareTo(price) < 0 || price.compareTo(BigDecimal.ZERO) <= 0) {
            throw new TryonValidationException("INVALID_PRICE", "价格不合法：原价必须大于等于现价且均大于 0");
        }
        return new ValidatedPrice(orig.doubleValue(), price.doubleValue());
    }

    private BigDecimal parsePositivePrice(String raw, String fieldName) {
        if (raw == null || containsAsciiControlChar(raw)) {
            throw new TryonValidationException("INVALID_PRICE", fieldName + " 必须是合法正数");
        }
        String trimmed = raw.trim();
        if (!DECIMAL_PRICE_RE.matcher(trimmed).matches()) {
            throw new TryonValidationException("INVALID_PRICE", fieldName + " 必须是合法正数");
        }
        BigDecimal parsed;
        try {
            parsed = new BigDecimal(trimmed);
        } catch (NumberFormatException e) {
            throw new TryonValidationException("INVALID_PRICE", fieldName + " 必须是合法正数");
        }
        if (parsed.compareTo(BigDecimal.ZERO) <= 0) {
            throw new TryonValidationException("INVALID_PRICE", fieldName + " 必须大于 0");
        }
        BigDecimal rounded = parsed.setScale(2, RoundingMode.HALF_UP);
        if (rounded.compareTo(BigDecimal.ZERO) <= 0 || rounded.compareTo(MAX_REASONABLE_PRICE_USD) > 0) {
            throw new TryonValidationException("INVALID_PRICE", fieldName + " 必须在 0.01 到 999999.99 之间");
        }
        return rounded;
    }

    public ValidatedImage validateImage(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new TryonValidationException("INVALID_IMAGE", "图片文件不能为空");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new TryonValidationException("INVALID_IMAGE", "读取图片文件失败");
        }
        return validateImageBytes(bytes);
    }

    public ValidatedImage validateImageBytes(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            throw new TryonValidationException("INVALID_IMAGE", "图片文件不能为空");
        }
        if (bytes.length > MAX_IMAGE_BYTES) {
            throw new TryonValidationException("FILE_TOO_LARGE", "图片大小不能超过 5MB");
        }

        if (isJpegMagic(bytes)) {
            if (!canDecodeWithImageIO(bytes)) {
                throw new TryonValidationException("INVALID_IMAGE", "无效或损坏的 JPEG 图片");
            }
            return new ValidatedImage(bytes, ".jpg", "image/jpeg");
        }

        if (isPngMagic(bytes)) {
            if (!canDecodeWithImageIO(bytes)) {
                throw new TryonValidationException("INVALID_IMAGE", "无效或损坏的 PNG 图片");
            }
            return new ValidatedImage(bytes, ".png", "image/png");
        }

        if (isWebpContainerHeader(bytes)) {
            if (!isValidWebpBytes(bytes)) {
                throw new TryonValidationException("INVALID_IMAGE", "无效或损坏的 WebP 图片");
            }
            return new ValidatedImage(bytes, ".webp", "image/webp");
        }

        throw new TryonValidationException("INVALID_IMAGE", "仅支持合法的 JPG、PNG 或 WebP 图片");
    }

    public Path resolveSafePath(Path rootDir, String... relativeSegments) {
        if (rootDir == null || relativeSegments == null || relativeSegments.length == 0) {
            throw new TryonValidationException("INVALID_PATH", "目标路径不能为空");
        }
        Path normalizedRoot = rootDir.toAbsolutePath().normalize();
        Path target = normalizedRoot;
        for (String seg : relativeSegments) {
            if (seg == null || seg.isEmpty() || containsAsciiControlChar(seg)
                    || ".".equals(seg) || seg.contains("..") || seg.contains("/") || seg.contains("\\")) {
                throw new TryonValidationException("INVALID_PATH", "检测到非法路径片段");
            }
            try {
                if (Path.of(seg).isAbsolute()) {
                    throw new TryonValidationException("INVALID_PATH", "不允许绝对路径片段");
                }
                target = target.resolve(seg).normalize();
            } catch (InvalidPathException ex) {
                throw new TryonValidationException("INVALID_PATH", "检测到非法路径片段");
            }
            if (!target.startsWith(normalizedRoot)) {
                throw new TryonValidationException("INVALID_PATH", "路径越界");
            }
        }
        if (target.equals(normalizedRoot)) {
            throw new TryonValidationException("INVALID_PATH", "目标路径不能指向根目录");
        }
        if (Files.exists(normalizedRoot)) {
            try {
                Path realRoot = normalizedRoot.toRealPath();
                Path probe = target;
                while (probe != null && !probe.equals(normalizedRoot)
                        && !Files.exists(probe, LinkOption.NOFOLLOW_LINKS)) {
                    probe = probe.getParent();
                }
                if (probe != null && Files.exists(probe, LinkOption.NOFOLLOW_LINKS)) {
                    Path realProbe = probe.toRealPath();
                    if (!realProbe.startsWith(realRoot)) {
                        throw new TryonValidationException("INVALID_PATH", "检测到非法符号链接或目录联接越界");
                    }
                    if (probe.equals(target) && realProbe.equals(realRoot)) {
                        throw new TryonValidationException("INVALID_PATH", "目标路径不能指向根目录");
                    }
                }
            } catch (IOException ex) {
                throw new TryonValidationException("INVALID_PATH", "路径解析失败");
            }
        }
        return target;
    }

    public static boolean isValidWebpBytes(byte[] bytes) {
        if (!isWebpContainerHeader(bytes)) {
            return false;
        }
        long riffSize = uint32LE(bytes, 4);
        if (riffSize < 12L || riffSize + 8L > bytes.length) {
            return false;
        }
        String fourCC = new String(bytes, 12, 4, StandardCharsets.US_ASCII);
        long chunkSize = uint32LE(bytes, 16);
        if (chunkSize <= 0L || 20L + chunkSize > bytes.length || riffSize < 12L + chunkSize) {
            return false;
        }
        return switch (fourCC) {
            case "VP8X" -> {
                if (chunkSize < 10L || bytes.length < 30) {
                    yield false;
                }
                int width = uint24LE(bytes, 24) + 1;
                int height = uint24LE(bytes, 27) + 1;
                yield width >= 1 && width <= 16384 && height >= 1 && height <= 16384;
            }
            case "VP8L" -> {
                if (chunkSize < 5L || bytes.length < 25 || (bytes[20] & 0xFF) != 0x2F) {
                    yield false;
                }
                long bits = uint32LE(bytes, 21);
                int width = (int) ((bits & 0x3FFFL) + 1L);
                int height = (int) (((bits >>> 14) & 0x3FFFL) + 1L);
                yield width >= 1 && width <= 16384 && height >= 1 && height <= 16384;
            }
            case "VP8 " -> {
                if (chunkSize < 10L || bytes.length < 30) {
                    yield false;
                }
                int frameTag = uint24LE(bytes, 20);
                if ((frameTag & 0x01) != 0) {
                    yield false;
                }
                if ((bytes[23] & 0xFF) != 0x9D || (bytes[24] & 0xFF) != 0x01 || (bytes[25] & 0xFF) != 0x2A) {
                    yield false;
                }
                int width = (bytes[26] & 0xFF) | ((bytes[27] & 0x3F) << 8);
                int height = (bytes[28] & 0xFF) | ((bytes[29] & 0x3F) << 8);
                yield width >= 1 && height >= 1;
            }
            default -> false;
        };
    }

    private static boolean isJpegMagic(byte[] bytes) {
        return bytes.length >= 4
                && (bytes[0] & 0xFF) == 0xFF
                && (bytes[1] & 0xFF) == 0xD8
                && (bytes[2] & 0xFF) == 0xFF;
    }

    private static boolean isPngMagic(byte[] bytes) {
        return bytes.length >= 24
                && (bytes[0] & 0xFF) == 0x89
                && bytes[1] == 0x50
                && bytes[2] == 0x4E
                && bytes[3] == 0x47
                && bytes[4] == 0x0D
                && bytes[5] == 0x0A
                && bytes[6] == 0x1A
                && bytes[7] == 0x0A;
    }

    private static boolean isWebpContainerHeader(byte[] bytes) {
        return bytes != null
                && bytes.length >= 20
                && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P';
    }

    private static boolean canDecodeWithImageIO(byte[] bytes) {
        try {
            BufferedImage img = ImageIO.read(new ByteArrayInputStream(bytes));
            return img != null && img.getWidth() > 0 && img.getHeight() > 0;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }

    private static long uint32LE(byte[] b, int offset) {
        return (b[offset] & 0xFFL)
                | ((b[offset + 1] & 0xFFL) << 8)
                | ((b[offset + 2] & 0xFFL) << 16)
                | ((b[offset + 3] & 0xFFL) << 24);
    }

    private static int uint24LE(byte[] b, int offset) {
        return (b[offset] & 0xFF)
                | ((b[offset + 1] & 0xFF) << 8)
                | ((b[offset + 2] & 0xFF) << 16);
    }

    private static boolean containsAsciiControlChar(String raw) {
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (ch < 0x20 || ch == 0x7F) {
                return true;
            }
        }
        return false;
    }
}
