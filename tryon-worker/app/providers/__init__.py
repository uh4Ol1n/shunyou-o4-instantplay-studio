"""Try-on engine provider implementations and factory."""

from app.config import WorkerSettings
from app.providers.base import TryonProvider, TryonProviderError, TryonRequest
from app.providers.cloud_api_provider import CloudApiTryonProvider
from app.providers.local_catvton_provider import LocalCatvtonProvider
from app.providers.mock_provider import MockTryonProvider


def build_provider(settings: WorkerSettings) -> TryonProvider:
    """Instantiate the configured try-on provider."""
    mapping: dict[str, type[TryonProvider]] = {
        "mock": MockTryonProvider,
        "local_catvton": LocalCatvtonProvider,
        "cloud_api": CloudApiTryonProvider,
    }
    cls = mapping.get(settings.provider)
    if cls is None:
        raise ValueError(
            f"Unsupported TRYON_PROVIDER '{settings.provider}'. "
            f"Expected one of: {', '.join(mapping)}."
        )
    return cls(settings)


__all__ = [
    "TryonProvider",
    "TryonProviderError",
    "TryonRequest",
    "build_provider",
]
