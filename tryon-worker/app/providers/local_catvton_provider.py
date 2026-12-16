"""Local CatVTON provider adapter (M2 placeholder until GPU weights are installed)."""

from __future__ import annotations

import subprocess

from PIL import Image

from app.config import VALID_GENDERS, WorkerSettings
from app.providers.base import TryonProvider, TryonProviderError, TryonRequest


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
    """M2 adapter for offline RTX 4060 CatVTON inference."""

    provider_name = "local_catvton"

    def __init__(self, settings: WorkerSettings) -> None:
        super().__init__(settings)
        self._gpu = detect_nvidia_gpu()

    def gpu_name(self) -> str:
        return self._gpu

    def ready_genders(self) -> list[str]:
        return list(VALID_GENDERS)

    def generate(self, req: TryonRequest) -> Image.Image:
        raise TryonProviderError(
            503,
            "PROVIDER_NOT_READY",
            "local_catvton 引擎尚未完成 M2 权重与推理管线接入，当前联调请使用 TRYON_PROVIDER=mock",
        )
