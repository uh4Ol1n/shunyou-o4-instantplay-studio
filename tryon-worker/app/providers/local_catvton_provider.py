"""Offline RTX 4060 CatVTON provider adapter with fixed-canvas dual masks and zero-drift matting."""

from __future__ import annotations

import gc
import json
import os
import subprocess
import sys
import threading
from pathlib import Path
from typing import Any

from PIL import Image, UnidentifiedImageError

from app.config import VALID_GENDERS, WorkerSettings
from app.providers.base import (
    TryonProvider,
    TryonProviderError,
    TryonRequest,
    zero_transparent_rgb,
)


REQUIRED_CANVAS_KEYS = (
    "orig_width",
    "orig_height",
    "canvas_width",
    "canvas_height",
    "scaled_width",
    "scaled_height",
    "x_offset",
    "y_offset",
    "bg_rgb",
)
POSITIVE_INT_CANVAS_KEYS = (
    "orig_width",
    "orig_height",
    "canvas_width",
    "canvas_height",
    "scaled_width",
    "scaled_height",
)
NON_NEGATIVE_INT_CANVAS_KEYS = ("x_offset", "y_offset")


def _is_strict_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def detect_nvidia_gpu() -> str:
    """Query local NVIDIA GPU name via nvidia-smi without pulling in PyTorch."""
    try:
        proc = subprocess.run(
            ["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return proc.stdout.strip().splitlines()[0].strip()
    except Exception:
        pass
    return "unknown"


class LocalCatvtonProvider(TryonProvider):
    """Offline GPU CatVTON inference adapter with OOM fallback and studio re-matting."""

    provider_name = "local_catvton"

    def __init__(self, settings: WorkerSettings) -> None:
        super().__init__(settings)
        self._gpu = detect_nvidia_gpu()
        self._load_lock = threading.Lock()
        self._pipe: Any = None
        self._active_dtype: Any = None
        self._active_size: tuple[int, int] = (768, 1024)
        self._mask_cache: dict[tuple[str, str], Any] = {}
        self._canvas_meta_cache: dict[str, dict[str, Any]] = {}

    def gpu_name(self) -> str:
        return self._gpu

    def _validate_gender_assets(self, gender: str) -> dict[str, Any]:
        """Validate {gender}_canvas.json and {gender}_{upper,lower}_mask.png using only stdlib + Pillow."""
        d = self.settings.catvton_masks_dir
        meta_path = d / f"{gender}_canvas.json"
        if not meta_path.is_file():
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                f"local_catvton 暂未完成 {gender} 素体画布标定（缺少 {meta_path}）",
            )
        try:
            raw_meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                f"local_catvton {gender} 素体画布配置损坏（{meta_path}）: {exc}",
            ) from exc

        if not isinstance(raw_meta, dict):
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                f"local_catvton {gender} 素体画布配置格式错误（必须为 JSON 对象）",
            )

        missing_keys = [k for k in REQUIRED_CANVAS_KEYS if k not in raw_meta]
        if missing_keys:
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                f"local_catvton {gender} 素体画布配置缺少必要字段: {', '.join(missing_keys)}",
            )

        for key in POSITIVE_INT_CANVAS_KEYS:
            val = raw_meta[key]
            if not _is_strict_int(val) or val <= 0:
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"local_catvton {gender} 画布字段 {key} 必须为正整数，当前为 {val!r}",
                )

        for key in NON_NEGATIVE_INT_CANVAS_KEYS:
            val = raw_meta[key]
            if not _is_strict_int(val) or val < 0:
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"local_catvton {gender} 画布字段 {key} 必须为非负整数，当前为 {val!r}",
                )

        canvas_w = raw_meta["canvas_width"]
        canvas_h = raw_meta["canvas_height"]
        if (
            raw_meta["x_offset"] + raw_meta["scaled_width"] > canvas_w
            or raw_meta["y_offset"] + raw_meta["scaled_height"] > canvas_h
        ):
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                f"local_catvton {gender} 画布缩放区域超出画布边界 ({canvas_w}x{canvas_h})",
            )

        bg_rgb = raw_meta["bg_rgb"]
        if (
            not isinstance(bg_rgb, (list, tuple))
            or len(bg_rgb) != 3
            or not all(_is_strict_int(c) and 0 <= c <= 255 for c in bg_rgb)
        ):
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                f"local_catvton {gender} 画布字段 bg_rgb 必须为长度 3 的 0..255 整数列表，当前为 {bg_rgb!r}",
            )

        expected_size = (canvas_w, canvas_h)
        for part in ("upper", "lower"):
            mask_path = d / f"{gender}_{part}_mask.png"
            if not mask_path.is_file():
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"local_catvton 缺少 {gender}/{part} 静态掩码文件 {mask_path}",
                )
            try:
                with Image.open(mask_path) as im:
                    im.load()
                    mask_size = im.size
            except (UnidentifiedImageError, OSError, ValueError) as exc:
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"local_catvton {gender}/{part} 静态掩码文件损坏（{mask_path}）: {exc}",
                ) from exc
            if mask_size != expected_size:
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"local_catvton {gender}/{part} 掩码尺寸 {mask_size} 与画布尺寸 {expected_size} 不匹配",
                )

        return raw_meta

    def _gender_files_exist(self, gender: str) -> bool:
        try:
            self._validate_gender_assets(gender)
            return True
        except TryonProviderError:
            return False

    def ready_genders(self) -> list[str]:
        if not self.settings.catvton_root.is_dir() or not self.settings.catvton_manifest.is_file():
            return []
        return [g for g in VALID_GENDERS if self._gender_files_exist(g)]

    def _load_gender_assets(self, gender: str) -> tuple[dict[str, Any], Any]:
        import numpy as np

        if gender not in self._canvas_meta_cache:
            self._canvas_meta_cache[gender] = self._validate_gender_assets(gender)
        return self._canvas_meta_cache[gender], np

    def _load_slot_mask(self, gender: str, slot: str) -> Any:
        import numpy as np

        key = (gender, slot)
        if key not in self._mask_cache:
            meta, _ = self._load_gender_assets(gender)
            expected_size = (meta["canvas_width"], meta["canvas_height"])
            mask_name = f"{gender}_{'upper' if slot == 'top' else 'lower'}_mask.png"
            mask_path = self.settings.catvton_masks_dir / mask_name
            if not mask_path.is_file():
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"local_catvton 缺少 {gender}/{slot} 静态掩码文件 {mask_path}",
                )
            try:
                with Image.open(mask_path) as im:
                    im.load()
                    if im.size != expected_size:
                        raise TryonProviderError(
                            503,
                            "PROVIDER_NOT_READY",
                            f"local_catvton {gender}/{slot} 掩码尺寸 {im.size} 与画布尺寸 {expected_size} 不匹配",
                        )
                    self._mask_cache[key] = np.array(im.convert("L"), dtype=np.uint8)
            except TryonProviderError:
                raise
            except (UnidentifiedImageError, OSError, ValueError) as exc:
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"local_catvton {gender}/{slot} 静态掩码文件损坏（{mask_path}）: {exc}",
                ) from exc
        return self._mask_cache[key]

    def _ensure_environment_ready(self, gender: str) -> tuple[dict[str, str], Any]:
        if not self.settings.catvton_root.is_dir() or not self.settings.catvton_manifest.is_file():
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                "local_catvton 未找到本地 CatVTON 代码或模型清单，请检查 E:\\tryon_local",
            )
        self._validate_gender_assets(gender)
        try:
            import cv2  # noqa: F401
            import numpy  # noqa: F401
            import torch
        except ImportError as exc:
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                f"当前 Python 环境缺少 GPU 推理依赖（请使用 catvton_venv 启动）: {exc}",
            ) from exc

        if not torch.cuda.is_available():
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                "未检测到可用 CUDA GPU，无法运行 local_catvton 离线推理",
            )

        try:
            manifest = json.loads(self.settings.catvton_manifest.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                f"CatVTON 模型清单损坏（{self.settings.catvton_manifest}）: {exc}",
            ) from exc
        if not isinstance(manifest, dict):
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                f"CatVTON 模型清单格式错误（必须为 JSON 对象）: {self.settings.catvton_manifest}",
            )
        for key in ("base_ckpt", "attn_ckpt"):
            ckpt_val = manifest.get(key, "")
            ckpt_path = Path(ckpt_val) if isinstance(ckpt_val, str) and ckpt_val else None
            if ckpt_path is None or not ckpt_path.is_dir():
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"CatVTON 权重目录不存在: {ckpt_val!r}",
                )
        return manifest, torch

    def _ensure_pipeline(self, manifest: dict[str, str], torch: Any, dtype: Any) -> Any:
        with self._load_lock:
            if self._pipe is not None and self._active_dtype == dtype:
                return self._pipe

            os.environ["HF_HOME"] = self.settings.hf_home
            os.environ["HF_HUB_OFFLINE"] = "1"
            os.environ["TRANSFORMERS_OFFLINE"] = "1"

            catvton_str = str(self.settings.catvton_root)
            if catvton_str not in sys.path:
                sys.path.insert(0, catvton_str)

            from model.pipeline import CatVTONPipeline  # noqa: E402

            if self._pipe is not None:
                del self._pipe
                self._pipe = None
                torch.cuda.empty_cache()

            pipe = CatVTONPipeline(
                base_ckpt=manifest["base_ckpt"],
                attn_ckpt=manifest["attn_ckpt"],
                attn_ckpt_version="mix",
                weight_dtype=dtype,
                device="cuda",
                skip_safety_check=True,
                use_tf32=True,
            )
            pipe.vae.enable_slicing()
            self._pipe = pipe
            self._active_dtype = dtype
            return self._pipe

    @staticmethod
    def _place_mannequin_on_canvas(img: Image.Image, meta: dict[str, Any]) -> tuple[Any, Any]:
        import numpy as np

        rgba = img.convert("RGBA")
        expected = (meta["orig_width"], meta["orig_height"])
        if rgba.size != expected:
            rgba = rgba.resize(expected, Image.Resampling.LANCZOS)
        resized = rgba.resize((meta["scaled_width"], meta["scaled_height"]), Image.Resampling.LANCZOS)
        canvas = Image.new("RGB", (meta["canvas_width"], meta["canvas_height"]), tuple(meta["bg_rgb"]))
        canvas.paste(resized, (meta["x_offset"], meta["y_offset"]), resized.getchannel("A"))
        alpha_canvas = Image.new("L", (meta["canvas_width"], meta["canvas_height"]), 0)
        alpha_canvas.paste(resized.getchannel("A"), (meta["x_offset"], meta["y_offset"]))
        return np.array(canvas, dtype=np.uint8), np.array(alpha_canvas, dtype=np.uint8)

    @staticmethod
    def _prepare_garment_white_bg(garment: Image.Image) -> Image.Image:
        rgba = garment.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (255, 255, 255))
        bg.paste(rgba, (0, 0), rgba.getchannel("A"))
        return bg

    @staticmethod
    def _extract_zero_drift_rgba(
        base_rgb: Any,
        base_alpha: Any,
        gen_rgb: Any,
        mask_l: Any,
        meta: dict[str, Any],
    ) -> Image.Image:
        import cv2
        import numpy as np

        h, w = gen_rgb.shape[:2]
        mask_bool = mask_l > 127

        # Measure local studio background RGB along exterior border just outside mask.
        ring = cv2.dilate(mask_bool.astype(np.uint8), np.ones((19, 19), np.uint8)) > 0
        bg_samples = gen_rgb[ring & (~mask_bool) & (base_alpha < 10)]
        studio_bg = (
            np.median(bg_samples, axis=0).astype(np.float32)
            if len(bg_samples) > 50
            else np.array(meta["bg_rgb"], dtype=np.float32)
        )

        gen_f = gen_rgb.astype(np.float32)
        diff_bg = np.linalg.norm(gen_f - studio_bg[None, None, :], axis=2)
        chroma = gen_f.max(axis=2) - gen_f.min(axis=2)
        min_rgb = gen_f.min(axis=2)
        b_minus_r = gen_f[:, :, 2] - gen_f[:, :, 0]

        # Connected-component background seeding marks studio background contiguous with any
        # exterior/arm-gap transparent studio region, keeping enclosed white clothes intact.
        # Where original mannequin had empty space (base_alpha < 15), also allow neutral/taupe studio shadows.
        ext_seed = (~mask_bool) & (base_alpha < 15)
        cast_shadow = (
            mask_bool
            & (base_alpha < 15)
            & (diff_bg < 205.0)
            & (chroma <= 28.0)
            & (min_rgb >= 98.0)
            & (b_minus_r <= 10.0)
        )
        flood_allowed = ext_seed | (mask_bool & (diff_bg < 26.0)) | cast_shadow
        flood_u8 = np.where(flood_allowed, np.uint8(255), np.uint8(0))
        n_cc, cc_labels = cv2.connectedComponents(flood_u8, connectivity=8)
        keep_bg = np.zeros(n_cc, dtype=bool)
        ext_labels = np.unique(cc_labels[ext_seed])
        ext_labels = ext_labels[ext_labels > 0]
        if len(ext_labels):
            keep_bg[ext_labels] = True
        sure_or_prob_bg = keep_bg[cc_labels]

        # Refine inside tight ROI around mask via GrabCut seeded by exterior & non-white body/clothes.
        ys, xs = np.where(mask_bool)
        pad = 24
        y0 = max(0, int(ys.min()) - pad)
        y1 = min(h, int(ys.max()) + pad + 1)
        x0 = max(0, int(xs.min()) - pad)
        x1 = min(w, int(xs.max()) + pad + 1)

        roi_rgb = gen_rgb[y0:y1, x0:x1]
        roi_mask = mask_bool[y0:y1, x0:x1]
        roi_base_a = base_alpha[y0:y1, x0:x1]
        roi_ff_bg = sure_or_prob_bg[y0:y1, x0:x1]
        roi_diff = diff_bg[y0:y1, x0:x1]
        roi_chroma = chroma[y0:y1, x0:x1]
        roi_min_rgb = min_rgb[y0:y1, x0:x1]
        roi_b_minus_r = b_minus_r[y0:y1, x0:x1]
        roi_cast_shadow = cast_shadow[y0:y1, x0:x1]

        gc_rgb = roi_rgb
        gc_mask = np.full(roi_rgb.shape[:2], cv2.GC_PR_FGD, dtype=np.uint8)
        gc_mask[roi_ff_bg] = cv2.GC_PR_BGD
        gc_mask[roi_ff_bg & ((roi_diff < 32.0) | roi_cast_shadow)] = cv2.GC_BGD
        gc_mask[(~roi_mask) & (roi_base_a < 15)] = cv2.GC_BGD
        fgd_anchor = (~roi_mask) & (roi_base_a > 235) & (roi_diff > 35.0)
        if not np.any(fgd_anchor):
            fgd_anchor = (~roi_mask) & (roi_base_a > 235)
        gc_mask[fgd_anchor] = cv2.GC_FGD

        bgd_model = np.zeros((1, 65), np.float64)
        fgd_model = np.zeros((1, 65), np.float64)
        if np.any(gc_mask == cv2.GC_BGD) and np.any((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD)):
            cv2.grabCut(gc_rgb, gc_mask, None, bgd_model, fgd_model, 3, cv2.GC_INIT_WITH_MASK)
            roi_fg = np.where((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD), np.uint8(255), np.uint8(0))
        else:
            roi_fg = np.where(~roi_ff_bg, np.uint8(255), np.uint8(0))

        # Post-GrabCut enclosed neutral-pocket & flank-cream cleanup for small isolated pockets
        # bordering dark garments or lateral wrist-hip / cuff-torso flanks.
        outside_white = (
            (~roi_mask)
            & (roi_base_a > 200)
            & (roi_diff < 55.0)
            & (roi_chroma <= 22.0)
        )
        roi_xs = np.broadcast_to(
            np.arange(x0, x1, dtype=np.float32)[None, :], roi_mask.shape
        )
        dil_kernel = np.ones((3, 3), np.uint8)

        lateral_zone = np.abs(roi_xs - w * 0.5) > 0.09 * w
        neutral_pocket = (
            (roi_fg > 0)
            & roi_mask
            & (roi_diff < 150.0)
            & (roi_chroma <= 22.0)
            & (roi_min_rgb >= 145.0)
            & (roi_b_minus_r <= 10.0)
        )
        if np.any(neutral_pocket):
            dark_garment = (roi_fg > 0) & (roi_min_rgb < 120.0)
            dark_garment_pinch = cv2.dilate(
                dark_garment.astype(np.uint8), np.ones((1, 5), np.uint8)
            ) > 0
            n_np, np_lbls, np_stats, np_centroids = cv2.connectedComponentsWithStats(
                neutral_pocket.astype(np.uint8), connectivity=8
            )
            for lbl in range(1, n_np):
                area = int(np_stats[lbl, cv2.CC_STAT_AREA])
                if area > 2000:
                    continue
                cx_global = float(np_centroids[lbl][0]) + x0
                if abs(cx_global - w * 0.5) <= 0.09 * w:
                    continue
                bbox_w = int(np_stats[lbl, cv2.CC_STAT_WIDTH])
                comp = np_lbls == lbl
                border = (cv2.dilate(comp.astype(np.uint8), dil_kernel) > 0) & (~comp)
                touches_outside_white = np.any(border & outside_white)
                lateral_outer = abs(cx_global - w * 0.5) > 0.095 * w
                borders_dark = np.any(border & dark_garment)
                borders_lateral = np.any(border & lateral_zone)

                left_border = np.zeros_like(comp)
                left_border[:, :-1] = comp[:, 1:] & (~comp[:, :-1])
                right_border = np.zeros_like(comp)
                right_border[:, 1:] = comp[:, :-1] & (~comp[:, 1:])
                horizontally_pinched = (
                    bbox_w <= 16
                    and np.any(left_border & dark_garment_pinch)
                    and np.any(right_border & dark_garment_pinch)
                )

                if horizontally_pinched or (
                    ((not touches_outside_white) or (lateral_outer and borders_dark))
                    and (borders_dark or borders_lateral)
                ):
                    roi_fg[comp] = 0

        # Clear narrow lateral cuff/armpit slits (including slight navy-spill b_minus_r <= 15)
        # pinched horizontally between dark garments (< 135) within 16px on both left and right.
        pinch_pocket = (
            (roi_fg > 0)
            & roi_mask
            & lateral_zone
            & (roi_diff < 150.0)
            & (roi_chroma <= 22.0)
            & (roi_min_rgb >= 145.0)
            & (roi_b_minus_r <= 15.0)
        )
        if np.any(pinch_pocket):
            dark_garment_pinch_row = cv2.dilate(
                ((roi_fg > 0) & (roi_min_rgb < 135.0)).astype(np.uint8),
                np.ones((1, 5), np.uint8),
            ) > 0
            dark_l = dark_garment_pinch_row.copy()
            dark_r = dark_garment_pinch_row.copy()
            for _ in range(16):
                dark_l[:, 1:] |= dark_l[:, :-1] & pinch_pocket[:, 1:]
                dark_r[:, :-1] |= dark_r[:, 1:] & pinch_pocket[:, :-1]
            row_pinched = pinch_pocket & lateral_zone & dark_l & dark_r
            if np.any(row_pinched):
                roi_fg[row_pinched] = 0

        roi_base_f = base_rgb[y0:y1, x0:x1].astype(np.float32)
        roi_base_chroma = roi_base_f.max(axis=2) - roi_base_f.min(axis=2)
        roi_diff_base = np.linalg.norm(roi_rgb.astype(np.float32) - roi_base_f, axis=2)
        preserved_skin = (roi_base_a > 200) & (roi_diff_base < 32.0) & (roi_base_chroma >= 26.0)
        flank_cream = (
            (roi_fg > 0)
            & roi_mask
            & (~preserved_skin)
            & (roi_diff < 165.0)
            & (roi_chroma <= 48.0)
            & (roi_min_rgb >= 98.0)
            & (roi_b_minus_r <= 8.0)
        )
        if np.any(flank_cream):
            dark_near = cv2.dilate(
                ((roi_fg > 0) & (roi_min_rgb < 115.0)).astype(np.uint8),
                np.ones((5, 5), np.uint8),
            ) > 0
            lateral_flank = cv2.dilate(
                ((~roi_mask) & (np.abs(roi_xs - w * 0.5) > 0.085 * w)).astype(np.uint8),
                np.ones((15, 15), np.uint8),
            ) > 0
            n_fc, fc_lbls, fc_stats, fc_centroids = cv2.connectedComponentsWithStats(
                flank_cream.astype(np.uint8), connectivity=8
            )
            for lbl in range(1, n_fc):
                if int(fc_stats[lbl, cv2.CC_STAT_AREA]) > 1500:
                    continue
                cx_global = float(fc_centroids[lbl][0]) + x0
                if abs(cx_global - w * 0.5) <= 0.09 * w:
                    continue
                comp = fc_lbls == lbl
                border = (cv2.dilate(comp.astype(np.uint8), dil_kernel) > 0) & (~comp)
                if (
                    (not np.any(border & outside_white))
                    and np.any(comp & dark_near)
                    and np.any(comp & lateral_flank)
                ):
                    roi_fg[comp] = 0

        mask_fg = ((roi_fg > 0) & roi_mask).astype(np.uint8)
        n_mi, mi_lbls, mi_stats, _ = cv2.connectedComponentsWithStats(mask_fg, connectivity=8)
        for lbl in range(1, n_mi):
            if int(mi_stats[lbl, cv2.CC_STAT_AREA]) < 800:
                comp = mi_lbls == lbl
                comp_border = cv2.dilate(comp.astype(np.uint8), dil_kernel) > 0
                if not np.any(comp_border & outside_white):
                    roi_fg[comp] = 0

        # Anchor solid exterior base body/garments before morphology & distance transform so
        # internal mask boundaries over continuous body/clothes never get eroded into 1px cracks.
        roi_fg[(~roi_mask) & (roi_base_a > 200)] = 255

        # Remove thin mask-seam noise and trim only outer 1px halo pixels close to studio_bg.
        roi_opened = cv2.morphologyEx(roi_fg, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
        n_lbl, lbls, stats, _ = cv2.connectedComponentsWithStats(roi_opened, connectivity=8)
        roi_clean = np.zeros_like(roi_fg)
        for lbl in range(1, n_lbl):
            if stats[lbl, cv2.CC_STAT_AREA] >= 400:
                roi_clean[lbls == lbl] = 255

        dist_in = cv2.distanceTransform(roi_clean, cv2.DIST_L2, 3)
        outer_halo = (dist_in > 0) & (dist_in <= 1.3) & (roi_diff < 52.0)
        roi_trimmed = roi_clean.copy()
        roi_trimmed[outer_halo] = 0

        # Smooth anti-aliased alpha without destructive RGB subtraction on solid dark garment pixels.
        roi_alpha = cv2.GaussianBlur(roi_trimmed.astype(np.float32), (3, 3), 0.65)
        solid_core = cv2.erode(roi_trimmed, np.ones((3, 3), np.uint8)) > 0
        roi_alpha[solid_core] = 255.0

        gen_alpha_full = base_alpha.astype(np.float32).copy()
        gen_alpha_full[y0:y1, x0:x1][roi_mask] = roi_alpha[roi_mask]
        out_alpha_canvas = np.clip(np.round(gen_alpha_full), 0, 255).astype(np.uint8)

        # Keep RGB strictly from gen_rgb inside mask (without leaking outside mask) and zero transparent RGB.
        mask_f = mask_bool.astype(np.float32)
        mask_feather = cv2.GaussianBlur(mask_f, (3, 3), 0.5)
        comp_rgb = np.where(mask_bool[:, :, None], gen_rgb, base_rgb).astype(np.float32)
        blend_w = np.clip(mask_feather, 0.0, 1.0)[:, :, None]
        out_rgb_canvas = np.clip(
            base_rgb.astype(np.float32) * (1.0 - blend_w) + comp_rgb * blend_w, 0, 255
        ).astype(np.uint8)

        # Inward color defringe on semi-transparent boundary pixels inside mask so dark garments
        # do not retain bright studio-blended edge pixels when displayed over dark UI surfaces.
        solid_fg = mask_bool & (out_alpha_canvas >= 245)
        semi_edge = mask_bool & (out_alpha_canvas > 0) & (~solid_fg)
        if np.any(semi_edge) and np.any(solid_fg):
            prop_rgb = out_rgb_canvas.copy()
            prop_valid = solid_fg.copy()
            for _ in range(4):
                need = semi_edge & (~prop_valid)
                if not np.any(need):
                    break
                v_f = prop_valid.astype(np.float32)
                cnt = cv2.boxFilter(v_f, -1, (3, 3), normalize=False, borderType=cv2.BORDER_REPLICATE)
                sum_rgb = cv2.boxFilter(
                    prop_rgb.astype(np.float32) * v_f[:, :, None],
                    -1,
                    (3, 3),
                    normalize=False,
                    borderType=cv2.BORDER_REPLICATE,
                )
                fill = need & (cnt > 0.5)
                if not np.any(fill):
                    break
                prop_rgb[fill] = np.clip(sum_rgb[fill] / cnt[fill, None], 0, 255).astype(np.uint8)
                prop_valid[fill] = True
            out_rgb_canvas[semi_edge & prop_valid] = prop_rgb[semi_edge & prop_valid]

        x_off, y_off = meta["x_offset"], meta["y_offset"]
        sw, sh = meta["scaled_width"], meta["scaled_height"]
        crop_rgba = np.dstack([out_rgb_canvas, out_alpha_canvas])[y_off : y_off + sh, x_off : x_off + sw]
        orig_img = Image.fromarray(crop_rgba, mode="RGBA").resize(
            (meta["orig_width"], meta["orig_height"]),
            Image.Resampling.LANCZOS,
        )
        return zero_transparent_rgb(orig_img)

    def generate(self, req: TryonRequest) -> Image.Image:
        manifest, torch = self._ensure_environment_ready(req.gender)
        meta, _ = self._load_gender_assets(req.gender)
        mask_l = self._load_slot_mask(req.gender, req.slot)
        base_img = self.load_base_mannequin(req)
        base_rgb, base_alpha = self._place_mannequin_on_canvas(base_img, meta)
        garment_rgb = self._prepare_garment_white_bg(req.garment_image)

        canvas_size = (meta["canvas_width"], meta["canvas_height"])
        base_pil = Image.fromarray(base_rgb, mode="RGB")
        mask_pil = Image.fromarray(mask_l, mode="L")

        tiers = [
            (torch.bfloat16, canvas_size[0], canvas_size[1]),
            (torch.float16, canvas_size[0], canvas_size[1]),
            (torch.float16, 512, 768),
        ]
        last_err: Exception | None = None
        pipe: Any = None
        out_list: Any = None

        for dtype, width, height in tiers:
            try:
                pipe = self._ensure_pipeline(manifest, torch, dtype)
                in_base = base_pil if (width, height) == base_pil.size else base_pil.resize((width, height), Image.Resampling.LANCZOS)
                in_mask = mask_pil if (width, height) == mask_pil.size else mask_pil.resize((width, height), Image.Resampling.NEAREST)
                generator = torch.Generator(device="cuda").manual_seed(self.settings.catvton_seed)
                with torch.inference_mode():
                    out_list = pipe(
                        image=in_base,
                        condition_image=garment_rgb,
                        mask=in_mask,
                        num_inference_steps=self.settings.catvton_steps,
                        guidance_scale=self.settings.catvton_guidance,
                        width=width,
                        height=height,
                        generator=generator,
                    )
                torch.cuda.synchronize()
                gen_pil = out_list[0].convert("RGB")
                if gen_pil.size != canvas_size:
                    gen_pil = gen_pil.resize(canvas_size, Image.Resampling.LANCZOS)

                import numpy as np

                gen_rgb = np.array(gen_pil, dtype=np.uint8)
                return self._extract_zero_drift_rgba(base_rgb, base_alpha, gen_rgb, mask_l, meta)
            except torch.cuda.OutOfMemoryError as exc:
                last_err = exc
                pipe = None
                out_list = None
                with self._load_lock:
                    self._pipe = None
                    self._active_dtype = None
                gc.collect()
                torch.cuda.empty_cache()

        raise TryonProviderError(
            500,
            "CUDA_OUT_OF_MEMORY",
            f"RTX 4060 显存不足，所有降级分辨率均推理失败: {last_err}",
        )
