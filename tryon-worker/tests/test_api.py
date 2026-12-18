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


def _make_settings(
    provider: str = "mock",
    cloud_api_key: str = "",
    catvton_manifest: Path | None = None,
) -> WorkerSettings:
    return WorkerSettings(
        provider=provider,
        mock_delay_ms=0,
        max_upload_mb=5,
        assets_root=DEFAULT_ASSETS_ROOT.resolve(),
        host="127.0.0.1",
        port=8091,
        cloud_api_key=cloud_api_key,
        catvton_manifest=catvton_manifest if catvton_manifest is not None else Path(r"E:\tryon_local\models_manifest.json"),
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
    assert out.size == (344, 1080)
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


def test_unready_providers_return_503_json(tmp_path: Path) -> None:
    missing_manifest = tmp_path / "missing_manifest.json"
    catvton_client = TestClient(
        create_app(_make_settings("local_catvton", catvton_manifest=missing_manifest))
    )
    assert catvton_client.get("/v1/health").json()["provider"] == "local_catvton"
    assert catvton_client.get("/v1/health").json()["readyGenders"] == []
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


def test_autocrop_strips_white_margin_and_centers_zero_bleed() -> None:
    # Build a 400x400 image with thick pure white border and a centered 120x200 garment.
    img = Image.new("RGB", (400, 400), (255, 255, 255))
    for y in range(100, 300):
        for x in range(140, 260):
            img.putpixel((x, y), (35, 110, 75))
    buf = io.BytesIO()
    img.save(buf, format="PNG")

    client = TestClient(create_app(_make_settings("mock")))
    resp = client.post(
        "/v1/garment/autocrop",
        data={"padding_ratio": "0.06", "target_size": "512"},
        files={"file": ("cart_item.png", buf.getvalue(), "image/png")},
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "image/webp"
    assert resp.headers["x-crop-output-size"] == "512x512"
    assert int(resp.headers["x-crop-elapsed-ms"]) >= 0

    out = Image.open(io.BytesIO(resp.content))
    assert out.size == (512, 512)
    assert out.mode == "RGBA"
    # Corner is transparent and center contains green garment; transparent pixels have zero RGB bleed.
    assert out.getpixel((0, 0))[3] == 0
    assert out.getpixel((256, 256))[1] > 90
    pixels = out.get_flattened_data() if hasattr(out, "get_flattened_data") else out.getdata()
    bleed_pixels = sum(1 for r, g, b, a in pixels if a == 0 and (r or g or b))
    assert bleed_pixels == 0


def test_autocrop_validation_and_custom_size() -> None:
    client = TestClient(create_app(_make_settings("mock")))
    ok = client.post(
        "/v1/garment/autocrop",
        data={"padding_ratio": "0.10", "target_size": "256"},
        files={"file": ("garment.png", _garment_bytes((180, 50, 60)), "image/png")},
    )
    assert ok.status_code == 200
    out = Image.open(io.BytesIO(ok.content))
    assert out.size == (256, 256)

    bad_pad = client.post(
        "/v1/garment/autocrop",
        data={"padding_ratio": "0.5"},
        files={"file": ("garment.png", _garment_bytes(), "image/png")},
    )
    assert bad_pad.status_code == 400
    assert bad_pad.json()["code"] == "INVALID_PADDING"

    bad_size = client.post(
        "/v1/garment/autocrop",
        data={"target_size": "32"},
        files={"file": ("garment.png", _garment_bytes(), "image/png")},
    )
    assert bad_size.status_code == 400
    assert bad_size.json()["code"] == "INVALID_TARGET_SIZE"
