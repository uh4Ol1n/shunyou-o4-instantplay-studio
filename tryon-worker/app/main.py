"""FastAPI entrypoint for the pluggable virtual try-on worker microservice."""

from __future__ import annotations

import asyncio
import io
import time
from typing import Optional

from fastapi import FastAPI, File, Form, UploadFile
from fastapi.responses import JSONResponse, Response
from PIL import Image, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

from app.autocrop import autocrop_garment
from app.config import VALID_GENDERS, VALID_SLOTS, WorkerSettings, load_settings
from app.providers import TryonProviderError, TryonRequest, build_provider
from app.providers.base import zero_transparent_rgb

SOLID_BG_COLOR = (236, 238, 242)


def _error_response(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"code": code, "message": message})


async def _read_and_decode_image(
    upload: UploadFile, field_name: str, max_bytes: int
) -> Image.Image:
    raw = await upload.read()
    if not raw:
        raise TryonProviderError(400, "EMPTY_FILE", f"{field_name} 不能为空文件")
    if len(raw) > max_bytes:
        raise TryonProviderError(
            400,
            "FILE_TOO_LARGE",
            f"{field_name} 大小超过限制（最大 {max_bytes // (1024 * 1024)} MB）",
        )
    try:
        with Image.open(io.BytesIO(raw)) as img:
            img.load()
            return img.convert("RGBA")
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise TryonProviderError(
            400, "INVALID_IMAGE", f"{field_name} 不是有效的图片文件"
        ) from exc


def _encode_webp(image: Image.Image, transparent_bg: bool) -> bytes:
    buf = io.BytesIO()
    if transparent_bg:
        clean = zero_transparent_rgb(image)
        clean.save(buf, format="WEBP", lossless=True, method=6, exact=True)
    else:
        rgba = image.convert("RGBA")
        canvas = Image.new("RGB", rgba.size, SOLID_BG_COLOR)
        canvas.paste(rgba, (0, 0), rgba.getchannel("A"))
        canvas.save(buf, format="WEBP", quality=92, method=6)
    return buf.getvalue()


def create_app(custom_settings: Optional[WorkerSettings] = None) -> FastAPI:
    """Create a configured FastAPI application instance."""
    settings = custom_settings or load_settings()
    provider = build_provider(settings)
    infer_lock = asyncio.Lock()

    application = FastAPI(
        title="瞬游工坊 Try-On Worker",
        version="1.0.0",
        description="Pluggable virtual try-on microservice (mock / local_catvton / cloud_api).",
    )

    @application.get("/v1/health")
    async def health() -> dict[str, object]:
        return {
            "status": "ok",
            "provider": provider.provider_name,
            "gpu": provider.gpu_name(),
            "readyGenders": provider.ready_genders(),
        }

    @application.post("/v1/tryon/generate")
    async def generate(
        gender: str = Form(...),
        slot: str = Form(...),
        garment_image: UploadFile = File(...),
        base_image: Optional[UploadFile] = File(None),
        transparent_bg: bool = Form(True),
    ) -> Response:
        norm_gender = gender.strip().lower()
        norm_slot = slot.strip().lower()
        if norm_gender not in VALID_GENDERS:
            return _error_response(
                400,
                "INVALID_GENDER",
                f"gender 必须为 {', '.join(VALID_GENDERS)} 之一",
            )
        if norm_slot not in VALID_SLOTS:
            return _error_response(
                400,
                "INVALID_SLOT",
                f"slot 必须为 {', '.join(VALID_SLOTS)} 之一",
            )

        try:
            garment_img = await _read_and_decode_image(
                garment_image, "garment_image", settings.max_upload_bytes
            )
            base_img = (
                await _read_and_decode_image(
                    base_image, "base_image", settings.max_upload_bytes
                )
                if base_image is not None
                else None
            )

            req = TryonRequest(
                gender=norm_gender,
                slot=norm_slot,
                garment_image=garment_img,
                base_image=base_img,
            )

            started = time.perf_counter()
            async with infer_lock:
                result_img = await run_in_threadpool(provider.generate, req)
            webp_bytes = await run_in_threadpool(_encode_webp, result_img, transparent_bg)
            elapsed_ms = int(round((time.perf_counter() - started) * 1000))

            return Response(
                content=webp_bytes,
                media_type="image/webp",
                headers={
                    "X-Tryon-Provider": provider.provider_name,
                    "X-Tryon-Elapsed-Ms": str(elapsed_ms),
                },
            )
        except TryonProviderError as exc:
            return _error_response(exc.status_code, exc.code, exc.message)
        except Exception as exc:
            return _error_response(500, "INTERNAL_ERROR", f"试衣服务内部异常: {exc}")

    @application.post("/v1/garment/autocrop")
    async def garment_autocrop(
        file: UploadFile = File(...),
        padding_ratio: float = Form(0.06),
        target_size: int = Form(512),
    ) -> Response:
        if not (0.0 <= padding_ratio <= 0.35):
            return _error_response(
                400,
                "INVALID_PADDING",
                "padding_ratio 必须在 0.0 到 0.35 之间",
            )
        if not (64 <= target_size <= 2048):
            return _error_response(
                400,
                "INVALID_TARGET_SIZE",
                "target_size 必须在 64 到 2048 之间",
            )

        try:
            garment_img = await _read_and_decode_image(
                file, "file", settings.max_upload_bytes
            )
            started = time.perf_counter()
            cropped_img, orig_bbox = await run_in_threadpool(
                autocrop_garment, garment_img, padding_ratio, target_size
            )
            webp_bytes = await run_in_threadpool(_encode_webp, cropped_img, True)
            elapsed_ms = int(round((time.perf_counter() - started) * 1000))
            return Response(
                content=webp_bytes,
                media_type="image/webp",
                headers={
                    "X-Crop-Original-Box": ",".join(str(v) for v in orig_bbox),
                    "X-Crop-Output-Size": f"{target_size}x{target_size}",
                    "X-Crop-Elapsed-Ms": str(elapsed_ms),
                },
            )
        except TryonProviderError as exc:
            return _error_response(exc.status_code, exc.code, exc.message)
        except Exception as exc:
            return _error_response(500, "INTERNAL_ERROR", f"商品图裁剪失败: {exc}")

    return application


app = create_app()
