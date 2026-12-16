"""Configuration settings for the tryon-worker microservice."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

VALID_GENDERS = ("female", "male")
VALID_SLOTS = ("top", "bottom")
VALID_PROVIDERS = ("mock", "local_catvton", "cloud_api")

WORKER_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ASSETS_ROOT = WORKER_ROOT.parent / "src" / "main" / "resources" / "static" / "assets"


@dataclass(frozen=True)
class WorkerSettings:
    """Runtime settings resolved from environment variables."""

    provider: str
    mock_delay_ms: int
    max_upload_mb: int
    assets_root: Path
    host: str
    port: int
    cloud_api_key: str

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


def load_settings() -> WorkerSettings:
    """Load worker settings from environment variables with safe defaults."""
    provider = os.getenv("TRYON_PROVIDER", "mock").strip().lower()
    mock_delay_ms = max(0, int(os.getenv("TRYON_MOCK_DELAY_MS", "400")))
    max_upload_mb = max(1, int(os.getenv("TRYON_MAX_UPLOAD_MB", "5")))
    assets_env = os.getenv("TRYON_ASSETS_ROOT", "").strip()
    assets_root = Path(assets_env).resolve() if assets_env else DEFAULT_ASSETS_ROOT.resolve()
    host = os.getenv("TRYON_HOST", "127.0.0.1").strip() or "127.0.0.1"
    port = int(os.getenv("TRYON_PORT", "8091"))
    cloud_api_key = os.getenv("TRYON_CLOUD_API_KEY", "").strip()
    return WorkerSettings(
        provider=provider,
        mock_delay_ms=mock_delay_ms,
        max_upload_mb=max_upload_mb,
        assets_root=assets_root,
        host=host,
        port=port,
        cloud_api_key=cloud_api_key,
    )
