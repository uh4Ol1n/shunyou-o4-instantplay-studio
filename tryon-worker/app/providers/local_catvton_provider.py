"""Offline RTX 4060 CatVTON provider adapter with fixed-canvas dual masks and zero-drift matting."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from pathlib import Path
from typing import Any

from PIL import Image

from app.config import VALID_GENDERS, WorkerSettings
from app.providers.base import (
    TryonProvider,
    TryonProviderError,
    TryonRequest,
    zero_transparent_rgb,
)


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

    def _gender_files_exist(self, gender: str) -> bool:
        d = self.settings.catvton_masks_dir
        return (
            (d / f"{gender}_canvas.json").is_file()
            and (d / f"{gender}_upper_mask.png").is_file()
            and (d / f"{gender}_lower_mask.png").is_file()
        )

    def ready_genders(self) -> list[str]:
        if not self.settings.catvton_root.is_dir() or not self.settings.catvton_manifest.is_file():
            return []
        return [g for g in VALID_GENDERS if self._gender_files_exist(g)]

    def _load_gender_assets(self, gender: str) -> tuple[dict[str, Any], Any]:
        import numpy as np

        if gender not in self._canvas_meta_cache:
            meta_path = self.settings.catvton_masks_dir / f"{gender}_canvas.json"
            if not meta_path.is_file():
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"local_catvton 暂未完成 {gender} 素体画布标定（缺少 {meta_path}）",
                )
            self._canvas_meta_cache[gender] = json.loads(meta_path.read_text(encoding="utf-8"))
        return self._canvas_meta_cache[gender], np

    def _load_slot_mask(self, gender: str, slot: str) -> Any:
        import numpy as np

        key = (gender, slot)
        if key not in self._mask_cache:
            mask_name = f"{gender}_{'upper' if slot == 'top' else 'lower'}_mask.png"
            mask_path = self.settings.catvton_masks_dir / mask_name
            if not mask_path.is_file():
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"local_catvton 缺少 {gender}/{slot} 静态掩码文件 {mask_path}",
                )
            with Image.open(mask_path) as im:
                self._mask_cache[key] = np.array(im.convert("L"), dtype=np.uint8)
        return self._mask_cache[key]

    def _ensure_environment_ready(self, gender: str) -> tuple[dict[str, str], Any]:
        if not self.settings.catvton_root.is_dir() or not self.settings.catvton_manifest.is_file():
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                "local_catvton 未找到本地 CatVTON 代码或模型清单，请检查 E:\\tryon_local",
            )
        if not self._gender_files_exist(gender):
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_READY",
                f"local_catvton 暂未完成 {gender} 素体静态双掩码标定",
            )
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

        manifest = json.loads(self.settings.catvton_manifest.read_text(encoding="utf-8"))
        for key in ("base_ckpt", "attn_ckpt"):
            ckpt_path = Path(manifest.get(key, ""))
            if not ckpt_path.is_dir():
                raise TryonProviderError(
                    503,
                    "PROVIDER_NOT_READY",
                    f"CatVTON 权重目录不存在: {ckpt_path}",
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

        diff_bg = np.linalg.norm(gen_rgb.astype(np.float32) - studio_bg[None, None, :], axis=2)

        # Border-seeded flood fill marks studio background contiguous with exterior, keeping white clothes intact.
        flood_allowed = ((~mask_bool) & (base_alpha < 15)) | (mask_bool & (diff_bg < 26.0))
        flood_u8 = np.where(flood_allowed, np.uint8(255), np.uint8(0))
        ff_mask = np.zeros((h + 2, w + 2), dtype=np.uint8)
        work = flood_u8.copy()
        seeds = [(2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3)]
        for sy in range(20, h - 20, 40):
            seeds.extend([(20, sy), (w - 21, sy)])
        for sx, sy in seeds:
            if work[sy, sx] == 255:
                cv2.floodFill(work, ff_mask, (sx, sy), 128)
        sure_or_prob_bg = work == 128

        # Refine inside tight ROI around mask via GrabCut seeded by exterior & core body.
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

        gc_mask = np.full(roi_rgb.shape[:2], cv2.GC_PR_FGD, dtype=np.uint8)
        gc_mask[roi_ff_bg] = cv2.GC_PR_BGD
        gc_mask[roi_ff_bg & (roi_diff < 20.0)] = cv2.GC_BGD
        gc_mask[(~roi_mask) & (roi_base_a < 15)] = cv2.GC_BGD
        gc_mask[(~roi_mask) & (roi_base_a > 235)] = cv2.GC_FGD

        bgd_model = np.zeros((1, 65), np.float64)
        fgd_model = np.zeros((1, 65), np.float64)
        if np.any(gc_mask == cv2.GC_BGD) and np.any((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD)):
            cv2.grabCut(roi_rgb, gc_mask, None, bgd_model, fgd_model, 3, cv2.GC_INIT_WITH_MASK)
            roi_fg = np.where((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD), np.uint8(255), np.uint8(0))
        else:
            roi_fg = np.where(~roi_ff_bg, np.uint8(255), np.uint8(0))

        # Remove thin mask-seam noise and trim only outer 1px halo pixels close to studio_bg.
        roi_opened = cv2.morphologyEx(roi_fg, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
        n_lbl, lbls, stats, _ = cv2.connectedComponentsWithStats(roi_opened, connectivity=8)
        roi_clean = np.zeros_like(roi_fg)
        for lbl in range(1, n_lbl):
            if stats[lbl, cv2.CC_STAT_AREA] >= 400:
                roi_clean[lbls == lbl] = 255

        dist_in = cv2.distanceTransform(roi_clean, cv2.DIST_L2, 3)
        outer_halo = (dist_in > 0) & (dist_in <= 1.2) & (roi_diff < 48.0)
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
        mask_feather = cv2.GaussianBlur(mask_f, (5, 5), 1.0)
        comp_rgb = np.where(mask_bool[:, :, None], gen_rgb, base_rgb).astype(np.float32)
        blend_w = np.clip(mask_feather, 0.0, 1.0)[:, :, None]
        out_rgb_canvas = np.clip(
            base_rgb.astype(np.float32) * (1.0 - blend_w) + comp_rgb * blend_w, 0, 255
        ).astype(np.uint8)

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
                torch.cuda.empty_cache()

        raise TryonProviderError(
            500,
            "CUDA_OUT_OF_MEMORY",
            f"RTX 4060 显存不足，所有降级分辨率均推理失败: {last_err}",
        )
