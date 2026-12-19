"""Abstract provider interface and shared request/error models."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from PIL import Image

from app.config import WorkerSettings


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


class TryonProviderError(Exception):
    """Structured error mapped to JSON HTTP responses."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


@dataclass(frozen=True)
class TryonRequest:
    """Validated input images and metadata for a single try-on step."""

    gender: str
    slot: str
    garment_image: Image.Image
    base_image: Optional[Image.Image] = None


class TryonProvider(ABC):
    """Base interface implemented by mock, local CatVTON, and cloud providers."""

    provider_name: str

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings

    def _base_mannequin_path(self, gender: str) -> Path:
        folder = "tryon" if gender == "female" else "tryon-male"
        return self.settings.assets_root / folder / "NONE_NONE.webp"

    def load_base_mannequin(self, req: TryonRequest) -> Image.Image:
        """Return caller-supplied base_image or load the gender default mannequin."""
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

    @abstractmethod
    def gpu_name(self) -> str:
        """Return GPU device description or 'none (mock)'."""

    @abstractmethod
    def ready_genders(self) -> list[str]:
        """Return genders supported by this provider."""

    @abstractmethod
    def generate(self, req: TryonRequest) -> Image.Image:
        """Synthesize a full-body RGBA image of the mannequin wearing the garment."""
