"""Abstract provider interface and shared request/error models."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional

from PIL import Image

from app.config import WorkerSettings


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

    @abstractmethod
    def gpu_name(self) -> str:
        """Return GPU device description or 'none (mock)'."""

    @abstractmethod
    def ready_genders(self) -> list[str]:
        """Return genders supported by this provider."""

    @abstractmethod
    def generate(self, req: TryonRequest) -> Image.Image:
        """Synthesize a full-body RGBA image of the mannequin wearing the garment."""
