"""Automated HTTP contract tests for tryon-worker."""

from __future__ import annotations

import io
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

WORKER_ROOT = Path(__file__).resolve().parent.parent
if str(WORKER_ROOT) not in sys.path:
    sys.path.insert(0, str(WORKER_ROOT))

from app.config import DEFAULT_ASSETS_ROOT, WorkerSettings  # noqa: E402
from app.main import create_app  # noqa: E402


def _make_settings(provider: str = "mock", cloud_api_key: str = "") -> WorkerSettings:
    return WorkerSettings(
        provider=provider,
        mock_delay_ms=0,
        max_upload_mb=5,
        assets_root=DEFAULT_ASSETS_ROOT.resolve(),
        host="127.0.0.1",
        port=8091,
        cloud_api_key=cloud_api_key,
    )


def _garment_bytes(
    color: tuple[int, int, int] = (200, 40, 40),
    size: tuple[int, int] = (240, 240),
) -> bytes:
    w, h = size
    img = Image.new("RGB", (w, h), (255, 255, 255))
    margin_x = max(10, w // 6)
    margin_y = max(10, h // 8)
    for y in range(margin_y, h - margin_y):
        for x in range(margin_x, w - margin_x):
            img.putpixel((x, y), color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_health_mock() -> None:
    client = TestClient(create_app(_make_settings("mock")))
    resp = client.get("/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["provider"] == "mock"
    assert body["readyGenders"] == ["female", "male"]


def test_female_top_transparent_zero_bleed() -> None:
    client = TestClient(create_app(_make_settings("mock")))
    resp = client.post(
        "/v1/tryon/generate",
        data={"gender": "female", "slot": "top", "transparent_bg": "true"},
        files={"garment_image": ("top.png", _garment_bytes((190, 30, 30)), "image/png")},
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "image/webp"
    assert resp.headers["x-tryon-provider"] == "mock"
    assert int(resp.headers["x-tryon-elapsed-ms"]) >= 0

    out = Image.open(io.BytesIO(resp.content))
    assert out.size == (299, 1080)
    assert out.mode == "RGBA"
    pixels = out.get_flattened_data() if hasattr(out, "get_flattened_data") else out.getdata()
    bleed_pixels = sum(1 for r, g, b, a in pixels if a == 0 and (r or g or b))
    assert bleed_pixels == 0


def test_female_two_stage_top_then_bottom_preserves_top() -> None:
    client = TestClient(create_app(_make_settings("mock")))
    stage1 = client.post(
        "/v1/tryon/generate",
        data={"gender": "female", "slot": "top", "transparent_bg": "true"},
        files={"garment_image": ("top.png", _garment_bytes((220, 40, 40), (240, 260)), "image/png")},
    )
    assert stage1.status_code == 200

    stage2 = client.post(
        "/v1/tryon/generate",
        data={"gender": "female", "slot": "bottom", "transparent_bg": "true"},
        files={
            "base_image": ("stage1.webp", stage1.content, "image/webp"),
            "garment_image": ("bottom.png", _garment_bytes((30, 70, 200), (180, 520)), "image/png"),
        },
    )
    assert stage2.status_code == 200

    img1 = Image.open(io.BytesIO(stage1.content)).convert("RGBA")
    img2 = Image.open(io.BytesIO(stage2.content)).convert("RGBA")
    assert img2.size == (299, 1080)

    # Chest pixel from stage 1 remains red while hip/thigh pixel turns blue in stage 2.
    chest_pixel = img2.getpixel((150, 320))
    lower_pixel = img2.getpixel((150, 620))
    assert chest_pixel[0] > 150 and chest_pixel[2] < 100
    assert lower_pixel[2] > 140 and lower_pixel[0] < 100
    assert img1.getpixel((150, 620)) != lower_pixel


def test_male_dimensions_and_opaque_mode() -> None:
    client = TestClient(create_app(_make_settings("mock")))
    resp = client.post(
        "/v1/tryon/generate",
        data={"gender": "male", "slot": "bottom", "transparent_bg": "false"},
        files={"garment_image": ("pants.png", _garment_bytes((40, 60, 120)), "image/png")},
    )
    assert resp.status_code == 200
    out = Image.open(io.BytesIO(resp.content))
    assert out.size == (292, 960)
    assert out.mode == "RGB"
    assert out.getpixel((0, 0)) == (236, 238, 242)


def test_validation_errors_return_400_json() -> None:
    client = TestClient(create_app(_make_settings("mock")))

    bad_gender = client.post(
        "/v1/tryon/generate",
        data={"gender": "other", "slot": "top"},
        files={"garment_image": ("top.png", _garment_bytes(), "image/png")},
    )
    assert bad_gender.status_code == 400
    assert bad_gender.json()["code"] == "INVALID_GENDER"

    bad_slot = client.post(
        "/v1/tryon/generate",
        data={"gender": "female", "slot": "shoes"},
        files={"garment_image": ("top.png", _garment_bytes(), "image/png")},
    )
    assert bad_slot.status_code == 400
    assert bad_slot.json()["code"] == "INVALID_SLOT"

    bad_image = client.post(
        "/v1/tryon/generate",
        data={"gender": "female", "slot": "top"},
        files={"garment_image": ("bad.png", b"not-an-image", "image/png")},
    )
    assert bad_image.status_code == 400
    assert bad_image.json()["code"] == "INVALID_IMAGE"

    oversized = client.post(
        "/v1/tryon/generate",
        data={"gender": "female", "slot": "top"},
        files={"garment_image": ("big.png", b"0" * (5 * 1024 * 1024 + 1), "image/png")},
    )
    assert oversized.status_code == 400
    assert oversized.json()["code"] == "FILE_TOO_LARGE"


def test_unready_providers_return_503_json() -> None:
    catvton_client = TestClient(create_app(_make_settings("local_catvton")))
    assert catvton_client.get("/v1/health").json()["provider"] == "local_catvton"
    res1 = catvton_client.post(
        "/v1/tryon/generate",
        data={"gender": "female", "slot": "top"},
        files={"garment_image": ("top.png", _garment_bytes(), "image/png")},
    )
    assert res1.status_code == 503
    assert res1.json()["code"] == "PROVIDER_NOT_READY"

    cloud_client = TestClient(create_app(_make_settings("cloud_api", cloud_api_key="")))
    assert cloud_client.get("/v1/health").json()["provider"] == "cloud_api"
    res2 = cloud_client.post(
        "/v1/tryon/generate",
        data={"gender": "male", "slot": "top"},
        files={"garment_image": ("top.png", _garment_bytes(), "image/png")},
    )
    assert res2.status_code == 503
    assert res2.json()["code"] == "PROVIDER_NOT_CONFIGURED"
