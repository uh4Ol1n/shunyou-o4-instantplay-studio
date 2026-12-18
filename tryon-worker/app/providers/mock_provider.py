"""Mock try-on provider for zero-GPU local integration and contract testing."""

from __future__ import annotations

import time
from pathlib import Path
from typing import Tuple

from PIL import Image, ImageChops

from app.config import VALID_GENDERS, WorkerSettings
from app.providers.base import TryonProvider, TryonProviderError, TryonRequest

# Target (x0, y0, x1, y1) fractional garment placement boxes per (gender, slot).
# Female mannequin is 299x1080; male mannequin is 292x960.
SLOT_BOX_RATIOS: dict[tuple[str, str], tuple[float, float, float, float]] = {
    ("female", "top"): (0.21, 0.175, 0.79, 0.485),
    ("female", "bottom"): (0.24, 0.455, 0.76, 0.905),
    ("male", "top"): (0.20, 0.175, 0.80, 0.505),
    ("male", "bottom"): (0.25, 0.475, 0.75, 0.915),
}


def zero_transparent_rgb(image: Image.Image) -> Image.Image:
    """Clear RGB channels to (0, 0, 0) wherever alpha == 0 to avoid WebP color bleed."""
    rgba = image.convert("RGBA")
    r, g, b, a = rgba.split()
    zero = Image.new("L", rgba.size, 0)
    visible = a.point(lambda v: 255 if v > 0 else 0)
    r = Image.composite(r, zero, visible)
    g = Image.composite(g, zero, visible)
    b = Image.composite(b, zero, visible)
    return Image.merge("RGBA", (r, g, b, a))


def strip_light_background(garment: Image.Image, threshold: int = 28) -> Image.Image:
    """Remove solid light/white backgrounds from an uploaded garment image and crop tight."""
    rgba = garment.convert("RGBA")
    if max(rgba.size) > 768:
        rgba.thumbnail((768, 768), Image.Resampling.LANCZOS)

    rgb = rgba.convert("RGB")
    w, h = rgb.size
    corners = [
        rgb.getpixel((0, 0)),
        rgb.getpixel((max(0, w - 1), 0)),
        rgb.getpixel((0, max(0, h - 1))),
        rgb.getpixel((max(0, w - 1), max(0, h - 1))),
    ]
    bg_color = tuple(sorted(c[i] for c in corners)[1] for i in range(3))

    # Only auto-strip when corners look like a clean light backdrop.
    if min(bg_color) >= 200:
        bg_img = Image.new("RGB", rgb.size, bg_color)
        diff = ImageChops.difference(rgb, bg_img).convert("L")
        fg_mask = diff.point(lambda v: 0 if v <= threshold else 255)
        alpha = ImageChops.darker(rgba.getchannel("A"), fg_mask)
        rgba.putalpha(alpha)

    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    return rgba


def _fit_into_box(
    garment: Image.Image, canvas_size: Tuple[int, int], box_ratios: Tuple[float, float, float, float]
) -> Image.Image:
    cw, ch = canvas_size
    x0 = int(round(cw * box_ratios[0]))
    y0 = int(round(ch * box_ratios[1]))
    x1 = int(round(cw * box_ratios[2]))
    y1 = int(round(ch * box_ratios[3]))
    box_w = max(1, x1 - x0)
    box_h = max(1, y1 - y0)

    gw, gh = garment.size
    scale = min(box_w / max(1, gw), box_h / max(1, gh))
    new_w = max(1, int(round(gw * scale)))
    new_h = max(1, int(round(gh * scale)))
    resized = garment.resize((new_w, new_h), Image.Resampling.LANCZOS)

    overlay = Image.new("RGBA", canvas_size, (0, 0, 0, 0))
    paste_x = x0 + (box_w - new_w) // 2
    paste_y = y0
    overlay.paste(resized, (paste_x, paste_y), resized)
    return overlay


class MockTryonProvider(TryonProvider):
    """Lightweight Pillow-based try-on mock for fast offline contract integration."""

    provider_name = "mock"

    def __init__(self, settings: WorkerSettings) -> None:
        super().__init__(settings)

    def gpu_name(self) -> str:
        return "none (mock)"

    def ready_genders(self) -> list[str]:
        return list(VALID_GENDERS)

    def _base_mannequin_path(self, gender: str) -> Path:
        folder = "tryon" if gender == "female" else "tryon-male"
        return self.settings.assets_root / folder / "NONE_NONE.webp"

    def _load_base(self, req: TryonRequest) -> Image.Image:
        if req.base_image is not None:
            return req.base_image.convert("RGBA")
        path = self._base_mannequin_path(req.gender)
        if not path.is_file():
            raise TryonProviderError(
                500,
                "BASE_MANNEQUIN_MISSING",
                f"Base mannequin not found at {path}",
            )
        with Image.open(path) as img:
            return img.convert("RGBA")

    def generate(self, req: TryonRequest) -> Image.Image:
        if self.settings.mock_delay_ms > 0:
            time.sleep(self.settings.mock_delay_ms / 1000.0)

        base = self._load_base(req)
        garment = strip_light_background(req.garment_image)
        box_ratios = SLOT_BOX_RATIOS[(req.gender, req.slot)]
        overlay = _fit_into_box(garment, base.size, box_ratios)
        composed = Image.alpha_composite(base, overlay)
        return zero_transparent_rgb(composed)
