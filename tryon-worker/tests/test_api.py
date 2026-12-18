"""Automated HTTP contract tests for tryon-worker."""

from __future__ import annotations

import gc
import io
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

WORKER_ROOT = Path(__file__).resolve().parent.parent
if str(WORKER_ROOT) not in sys.path:
    sys.path.insert(0, str(WORKER_ROOT))

from app.config import DEFAULT_ASSETS_ROOT, WorkerSettings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.providers.base import TryonProviderError, TryonRequest  # noqa: E402
from app.providers.local_catvton_provider import LocalCatvtonProvider  # noqa: E402


def _make_settings(
    provider: str = "mock",
    cloud_api_key: str = "",
    catvton_manifest: Path | None = None,
    catvton_root: Path | None = None,
    catvton_masks_dir: Path | None = None,
) -> WorkerSettings:
    return WorkerSettings(
        provider=provider,
        mock_delay_ms=0,
        max_upload_mb=5,
        assets_root=DEFAULT_ASSETS_ROOT.resolve(),
        host="127.0.0.1",
        port=8091,
        cloud_api_key=cloud_api_key,
        catvton_root=catvton_root if catvton_root is not None else Path(r"E:\tryon_local\CatVTON"),
        catvton_manifest=catvton_manifest if catvton_manifest is not None else Path(r"E:\tryon_local\models_manifest.json"),
        catvton_masks_dir=catvton_masks_dir if catvton_masks_dir is not None else Path(r"E:\tryon_local\masks"),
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


def _write_canvas_bundle(
    masks_dir: Path,
    gender: str,
    *,
    mask_size: tuple[int, int] = (768, 1024),
    upper_box: tuple[int, int, int, int] = (290, 210, 478, 490),
    lower_box: tuple[int, int, int, int] = (300, 495, 468, 880),
) -> dict[str, object]:
    masks_dir.mkdir(parents=True, exist_ok=True)
    if gender == "female":
        meta: dict[str, object] = {
            "gender": "female",
            "orig_width": 299,
            "orig_height": 1080,
            "canvas_width": 768,
            "canvas_height": 1024,
            "scaled_width": 266,
            "scaled_height": 960,
            "x_offset": 251,
            "y_offset": 32,
            "bg_rgb": [236, 238, 242],
        }
    else:
        meta = {
            "gender": "male",
            "orig_width": 344,
            "orig_height": 1080,
            "canvas_width": 768,
            "canvas_height": 1024,
            "scaled_width": 306,
            "scaled_height": 960,
            "x_offset": 231,
            "y_offset": 32,
            "bg_rgb": [236, 238, 242],
        }

    (masks_dir / f"{gender}_canvas.json").write_text(
        json.dumps(meta, indent=2), encoding="utf-8"
    )
    for part, box in (("upper", upper_box), ("lower", lower_box)):
        mask_img = Image.new("L", mask_size, 0)
        x0, y0, x1, y1 = box
        for y in range(max(0, y0), min(mask_size[1], y1)):
            for x in range(max(0, x0), min(mask_size[0], x1)):
                mask_img.putpixel((x, y), 255)
        mask_img.save(masks_dir / f"{gender}_{part}_mask.png", format="PNG")
    return meta


def _make_catvton_env(
    tmp_path: Path,
    genders: tuple[str, ...] = ("female",),
) -> tuple[Path, Path, Path]:
    catvton_root = tmp_path / "CatVTON"
    catvton_root.mkdir(parents=True, exist_ok=True)
    base_ckpt = tmp_path / "weights" / "base"
    attn_ckpt = tmp_path / "weights" / "attn"
    base_ckpt.mkdir(parents=True, exist_ok=True)
    attn_ckpt.mkdir(parents=True, exist_ok=True)

    manifest = tmp_path / "models_manifest.json"
    manifest.write_text(
        json.dumps({"base_ckpt": str(base_ckpt), "attn_ckpt": str(attn_ckpt)}),
        encoding="utf-8",
    )
    masks_dir = tmp_path / "masks"
    for gender in genders:
        _write_canvas_bundle(masks_dir, gender)
    return catvton_root, manifest, masks_dir


def _assert_webp_vp8l_zero_bleed(raw: bytes, expected_size: tuple[int, int]) -> Image.Image:
    assert raw[:4] == b"RIFF"
    assert raw[8:12] == b"WEBP"
    assert b"VP8L" in raw[:32]
    im = Image.open(io.BytesIO(raw))
    assert im.size == expected_size
    assert im.mode == "RGBA"
    pixels = im.get_flattened_data() if hasattr(im, "get_flattened_data") else im.getdata()
    bleed = sum(1 for r, g, b, a in pixels if a == 0 and (r or g or b))
    assert bleed == 0
    return im


def test_local_catvton_health_female_only_and_male_503(tmp_path: Path) -> None:
    catvton_root, manifest, masks_dir = _make_catvton_env(tmp_path, genders=("female",))
    client = TestClient(
        create_app(
            _make_settings(
                "local_catvton",
                catvton_manifest=manifest,
                catvton_root=catvton_root,
                catvton_masks_dir=masks_dir,
            )
        )
    )
    health = client.get("/v1/health")
    assert health.status_code == 200
    assert health.json()["provider"] == "local_catvton"
    assert health.json()["readyGenders"] == ["female"]

    male_resp = client.post(
        "/v1/tryon/generate",
        data={"gender": "male", "slot": "top"},
        files={"garment_image": ("top.png", _garment_bytes(), "image/png")},
    )
    assert male_resp.status_code == 503
    assert male_resp.json()["code"] == "PROVIDER_NOT_READY"


def test_local_catvton_health_female_and_male_ready(tmp_path: Path) -> None:
    catvton_root, manifest, masks_dir = _make_catvton_env(tmp_path, genders=("female", "male"))
    client = TestClient(
        create_app(
            _make_settings(
                "local_catvton",
                catvton_manifest=manifest,
                catvton_root=catvton_root,
                catvton_masks_dir=masks_dir,
            )
        )
    )
    health = client.get("/v1/health")
    assert health.status_code == 200
    assert health.json()["readyGenders"] == ["female", "male"]


def test_local_catvton_invalid_canvas_and_mismatched_mask_excluded(tmp_path: Path) -> None:
    catvton_root, manifest, masks_dir = _make_catvton_env(tmp_path, genders=("female", "male"))
    settings = _make_settings(
        "local_catvton",
        catvton_manifest=manifest,
        catvton_root=catvton_root,
        catvton_masks_dir=masks_dir,
    )

    # 1) Corrupted male_canvas.json excludes male and yields 503 PROVIDER_NOT_READY.
    (masks_dir / "male_canvas.json").write_text("{corrupted-json", encoding="utf-8")
    client = TestClient(create_app(settings))
    assert client.get("/v1/health").json()["readyGenders"] == ["female"]
    res_corrupt = client.post(
        "/v1/tryon/generate",
        data={"gender": "male", "slot": "top"},
        files={"garment_image": ("top.png", _garment_bytes(), "image/png")},
    )
    assert res_corrupt.status_code == 503
    assert res_corrupt.json()["code"] == "PROVIDER_NOT_READY"

    # 2) Missing required key bg_rgb excludes male and raises PROVIDER_NOT_READY.
    meta = _write_canvas_bundle(masks_dir, "male")
    del meta["bg_rgb"]
    (masks_dir / "male_canvas.json").write_text(json.dumps(meta), encoding="utf-8")
    provider = LocalCatvtonProvider(settings)
    assert provider.ready_genders() == ["female"]
    with pytest.raises(TryonProviderError) as exc_info:
        provider._validate_gender_assets("male")
    assert exc_info.value.status_code == 503
    assert exc_info.value.code == "PROVIDER_NOT_READY"

    # 3) Mismatched mask dimensions (512x512 vs 768x1024) exclude male and raise PROVIDER_NOT_READY.
    _write_canvas_bundle(masks_dir, "male")
    Image.new("L", (512, 512), 255).save(masks_dir / "male_upper_mask.png", format="PNG")
    client_mismatch = TestClient(create_app(settings))
    assert client_mismatch.get("/v1/health").json()["readyGenders"] == ["female"]
    res_mismatch = client_mismatch.post(
        "/v1/tryon/generate",
        data={"gender": "male", "slot": "top"},
        files={"garment_image": ("top.png", _garment_bytes(), "image/png")},
    )
    assert res_mismatch.status_code == 503
    assert res_mismatch.json()["code"] == "PROVIDER_NOT_READY"


def test_local_catvton_male_placement_zero_drift_and_two_stage_mocked(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pytest.importorskip("numpy")
    pytest.importorskip("cv2")
    torch = pytest.importorskip("torch")

    catvton_root, manifest, masks_dir = _make_catvton_env(tmp_path, genders=("female", "male"))
    settings = _make_settings(
        "local_catvton",
        catvton_manifest=manifest,
        catvton_root=catvton_root,
        catvton_masks_dir=masks_dir,
    )

    real_generator_cls = torch.Generator
    monkeypatch.setattr(torch.cuda, "is_available", lambda: True)
    monkeypatch.setattr(torch.cuda, "synchronize", lambda: None)
    monkeypatch.setattr(torch.cuda, "empty_cache", lambda: None)
    monkeypatch.setattr(torch, "Generator", lambda device="cpu": real_generator_cls())

    def fake_pipe(
        *,
        image: Image.Image,
        condition_image: Image.Image,
        mask: Image.Image,
        num_inference_steps: int,
        guidance_scale: float,
        width: int,
        height: int,
        generator: object,
    ) -> list[Image.Image]:
        assert image.size == (768, 1024)
        assert image.getpixel((0, 0)) == (236, 238, 242)
        garment_rgb = condition_image.convert("RGB")
        center_color = garment_rgb.getpixel((garment_rgb.width // 2, garment_rgb.height // 2))
        out = image.copy()
        fill = Image.new("RGB", out.size, center_color)
        out.paste(fill, (0, 0), mask.convert("L"))
        return [out]

    monkeypatch.setattr(LocalCatvtonProvider, "_ensure_pipeline", lambda self, m, t, d: fake_pipe)

    client = TestClient(create_app(settings))
    stage1 = client.post(
        "/v1/tryon/generate",
        data={"gender": "male", "slot": "top", "transparent_bg": "true"},
        files={"garment_image": ("top.png", _garment_bytes((210, 35, 35), (240, 260)), "image/png")},
    )
    assert stage1.status_code == 200
    assert stage1.headers["x-tryon-provider"] == "local_catvton"
    img1 = _assert_webp_vp8l_zero_bleed(stage1.content, (344, 1080))

    stage2 = client.post(
        "/v1/tryon/generate",
        data={"gender": "male", "slot": "bottom", "transparent_bg": "true"},
        files={
            "base_image": ("stage1.webp", stage1.content, "image/webp"),
            "garment_image": ("bottom.png", _garment_bytes((30, 65, 205), (180, 520)), "image/png"),
        },
    )
    assert stage2.status_code == 200
    img2 = _assert_webp_vp8l_zero_bleed(stage2.content, (344, 1080))

    # Head/face pixels in NONE_NONE.webp remain locked across both stages (within Lanczos resampling tolerance).
    with Image.open(DEFAULT_ASSETS_ROOT / "tryon-male" / "NONE_NONE.webp") as base_ref:
        base_rgba = base_ref.convert("RGBA")
        for fx, fy in ((172, 110), (168, 125), (176, 125)):
            p_out = img2.getpixel((fx, fy))
            p_ref = base_rgba.getpixel((fx, fy))
            assert p_out[3] > 200
            assert max(abs(a - b) for a, b in zip(p_out[:3], p_ref[:3])) <= 10

    # Stage-1 red top remains intact while stage-2 lower slot updates to blue.
    top_px = img2.getpixel((172, 350))
    bottom_px = img2.getpixel((172, 680))
    assert top_px[0] > 150 and top_px[2] < 100 and top_px[3] > 200
    assert bottom_px[2] > 150 and bottom_px[0] < 100 and bottom_px[3] > 200
    assert img1.getpixel((172, 680)) != bottom_px


def test_local_catvton_oom_fallback_clears_pipe_and_retries(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pytest.importorskip("numpy")
    pytest.importorskip("cv2")
    torch = pytest.importorskip("torch")

    catvton_root, manifest, masks_dir = _make_catvton_env(tmp_path, genders=("male",))
    settings = _make_settings(
        "local_catvton",
        catvton_manifest=manifest,
        catvton_root=catvton_root,
        catvton_masks_dir=masks_dir,
    )
    provider = LocalCatvtonProvider(settings)

    real_generator_cls = torch.Generator
    monkeypatch.setattr(torch.cuda, "is_available", lambda: True)
    monkeypatch.setattr(torch.cuda, "synchronize", lambda: None)
    monkeypatch.setattr(torch, "Generator", lambda device="cpu": real_generator_cls())

    events: list[str] = []
    real_gc_collect = gc.collect

    def tracked_gc_collect() -> int:
        events.append(f"gc:pipe={provider._pipe is None}:dtype={provider._active_dtype is None}")
        return real_gc_collect()

    def tracked_empty_cache() -> None:
        events.append(f"empty_cache:pipe={provider._pipe is None}:dtype={provider._active_dtype is None}")

    monkeypatch.setattr(gc, "collect", tracked_gc_collect)
    monkeypatch.setattr(torch.cuda, "empty_cache", tracked_empty_cache)

    def fake_ensure_pipeline(self: LocalCatvtonProvider, m: dict[str, str], t: object, dtype: object) -> object:
        events.append(f"load:{dtype}")
        if dtype == torch.bfloat16:
            def oom_pipe(**kwargs: object) -> list[Image.Image]:
                raise torch.cuda.OutOfMemoryError("simulated tier-1 OOM")

            self._pipe = oom_pipe
            self._active_dtype = dtype
            return oom_pipe

        def ok_pipe(*, image: Image.Image, **kwargs: object) -> list[Image.Image]:
            return [image.copy()]

        self._pipe = ok_pipe
        self._active_dtype = dtype
        return ok_pipe

    monkeypatch.setattr(LocalCatvtonProvider, "_ensure_pipeline", fake_ensure_pipeline)

    req = TryonRequest(
        gender="male",
        slot="top",
        garment_image=Image.new("RGBA", (240, 240), (200, 40, 40, 255)),
    )
    out = provider.generate(req)
    assert out.size == (344, 1080)
    assert out.mode == "RGBA"
    assert events == [
        f"load:{torch.bfloat16}",
        "gc:pipe=True:dtype=True",
        "empty_cache:pipe=True:dtype=True",
        f"load:{torch.float16}",
    ]

    # When all tiers raise OOM, provider raises TryonProviderError(500, "CUDA_OUT_OF_MEMORY") and clears _pipe.
    def always_oom_pipeline(self: LocalCatvtonProvider, m: dict[str, str], t: object, dtype: object) -> object:
        def oom_pipe(**kwargs: object) -> list[Image.Image]:
            raise torch.cuda.OutOfMemoryError("simulated persistent OOM")

        self._pipe = oom_pipe
        self._active_dtype = dtype
        return oom_pipe

    monkeypatch.setattr(LocalCatvtonProvider, "_ensure_pipeline", always_oom_pipeline)
    with pytest.raises(TryonProviderError) as exc_info:
        provider.generate(req)
    assert exc_info.value.status_code == 500
    assert exc_info.value.code == "CUDA_OUT_OF_MEMORY"
    assert provider._pipe is None
    assert provider._active_dtype is None
