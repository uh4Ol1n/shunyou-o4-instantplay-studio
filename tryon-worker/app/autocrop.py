"""Automatic border-stripping and tight centering for e-commerce garment uploads."""

from __future__ import annotations

from typing import Tuple

from PIL import Image, ImageChops

from app.providers.base import zero_transparent_rgb


def _has_transparent_corners(rgba: Image.Image) -> bool:
    w, h = rgba.size
    alpha = rgba.getchannel("A")
    pts = [(0, 0), (max(0, w - 1), 0), (0, max(0, h - 1)), (max(0, w - 1), max(0, h - 1))]
    transparent = sum(1 for x, y in pts if alpha.getpixel((x, y)) < 20)
    return transparent >= 3 and rgba.getbbox() is not None


def _autocrop_with_cv2(rgba: Image.Image) -> Tuple[Image.Image, Tuple[int, int, int, int]]:
    import cv2
    import numpy as np

    arr = np.array(rgba, dtype=np.uint8)
    h, w = arr.shape[:2]

    if _has_transparent_corners(rgba):
        alpha = arr[:, :, 3]
        fg = np.where(alpha > 12, np.uint8(255), np.uint8(0))
    else:
        corners = np.vstack([arr[0, :4, :3], arr[0, -4:, :3], arr[-1, :4, :3], arr[-1, -4:, :3]])
        bg_rgb = np.median(corners, axis=0).astype(np.float32)
        rgb = arr[:, :, :3].astype(np.float32)
        diff = np.linalg.norm(rgb - bg_rgb[None, None, :], axis=2)

        # Border-connected flood fill removes studio background while protecting light interior fabric.
        floodable = np.where(diff < 28.0, np.uint8(255), np.uint8(0))
        ff_mask = np.zeros((h + 2, w + 2), dtype=np.uint8)
        work = floodable.copy()
        step_x = max(1, w // 12)
        step_y = max(1, h // 12)
        seeds = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
        for sx in range(0, w, step_x):
            seeds.extend([(sx, 0), (sx, h - 1)])
        for sy in range(0, h, step_y):
            seeds.extend([(0, sy), (w - 1, sy)])
        for sx, sy in seeds:
            if work[sy, sx] == 255:
                cv2.floodFill(work, ff_mask, (sx, sy), 128)
        fg = np.where(work != 128, np.uint8(255), np.uint8(0))

    min_area = max(24, (w * h) // 1500)
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(fg, connectivity=8)
    clean_fg = np.zeros_like(fg)
    for lbl in range(1, num_labels):
        if stats[lbl, cv2.CC_STAT_AREA] >= min_area:
            clean_fg[labels == lbl] = 255

    if not np.any(clean_fg):
        clean_fg = np.where(arr[:, :, 3] > 0, np.uint8(255), np.uint8(0))
        if not np.any(clean_fg):
            return rgba, (0, 0, w, h)

    ys, xs = np.where(clean_fg > 0)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)

    if _has_transparent_corners(rgba):
        new_alpha = np.where(clean_fg > 0, arr[:, :, 3], np.uint8(0))
    else:
        soft = cv2.GaussianBlur(clean_fg.astype(np.float32), (3, 3), 0.6)
        new_alpha = np.clip(np.round(soft), 0, 255).astype(np.uint8)
        # Preserve interior hard opacity where core mask is solid.
        eroded = cv2.erode(clean_fg, np.ones((3, 3), np.uint8)) > 0
        new_alpha[eroded] = 255

    out = arr.copy()
    out[:, :, 3] = np.minimum(arr[:, :, 3], new_alpha)
    cropped = Image.fromarray(out, mode="RGBA").crop(bbox)
    return cropped, bbox


def _autocrop_with_pillow(rgba: Image.Image) -> Tuple[Image.Image, Tuple[int, int, int, int]]:
    w, h = rgba.size
    if _has_transparent_corners(rgba):
        bbox = rgba.getbbox() or (0, 0, w, h)
        return rgba.crop(bbox), bbox

    rgb = rgba.convert("RGB")
    corners = [
        rgb.getpixel((0, 0)),
        rgb.getpixel((max(0, w - 1), 0)),
        rgb.getpixel((0, max(0, h - 1))),
        rgb.getpixel((max(0, w - 1), max(0, h - 1))),
    ]
    bg_color = tuple(sorted(c[i] for c in corners)[1] for i in range(3))
    bg_img = Image.new("RGB", rgb.size, bg_color)
    diff = ImageChops.difference(rgb, bg_img).convert("L")
    fg_mask = diff.point(lambda v: 0 if v <= 26 else 255)
    alpha = ImageChops.darker(rgba.getchannel("A"), fg_mask)
    stripped = rgba.copy()
    stripped.putalpha(alpha)
    bbox = stripped.getbbox()
    if not bbox:
        bbox = (0, 0, w, h)
        return rgba, bbox
    return stripped.crop(bbox), bbox


def autocrop_garment(
    image: Image.Image, padding_ratio: float = 0.06, target_size: int = 512
) -> Tuple[Image.Image, Tuple[int, int, int, int]]:
    """Strip outer solid/white backdrop margins and center onto target_size x target_size RGBA."""
    rgba = image.convert("RGBA")
    try:
        cropped, bbox = _autocrop_with_cv2(rgba)
    except ImportError:
        cropped, bbox = _autocrop_with_pillow(rgba)

    inner = max(16, int(round(target_size * (1.0 - 2.0 * padding_ratio))))
    cw, ch = cropped.size
    scale = min(inner / max(1, cw), inner / max(1, ch))
    new_w = max(1, int(round(cw * scale)))
    new_h = max(1, int(round(ch * scale)))
    resized = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    paste_x = (target_size - new_w) // 2
    paste_y = (target_size - new_h) // 2
    canvas.paste(resized, (paste_x, paste_y), resized.getchannel("A"))
    return zero_transparent_rgb(canvas), bbox
