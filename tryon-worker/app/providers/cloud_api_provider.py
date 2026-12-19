"""Cloud API fallback try-on provider adapter."""

from __future__ import annotations

from PIL import Image

from app.config import VALID_GENDERS, WorkerSettings
from app.providers.base import TryonProvider, TryonProviderError, TryonRequest


class CloudApiTryonProvider(TryonProvider):
    """Fallback adapter for external cloud virtual try-on APIs."""

    provider_name = "cloud_api"

    def __init__(self, settings: WorkerSettings) -> None:
        super().__init__(settings)

    def gpu_name(self) -> str:
        return "cloud-api"

    def ready_genders(self) -> list[str]:
        return list(VALID_GENDERS)

    def generate(self, req: TryonRequest) -> Image.Image:
        if not self.settings.cloud_api_key:
            raise TryonProviderError(
                503,
                "PROVIDER_NOT_CONFIGURED",
                "cloud_api 模式未配置 TRYON_CLOUD_API_KEY，请改用 mock 或配置有效密钥",
            )
        raise TryonProviderError(
            503,
            "PROVIDER_NOT_IMPLEMENTED",
            "cloud_api 适配器尚未绑定具体云端供应商实现",
        )
