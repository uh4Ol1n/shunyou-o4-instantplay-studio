# tryon-worker（三态可插拔试衣微服务）

为 `shein_o4_game` 决赛「商家上传服装生成素体试衣图」提供统一 HTTP 试衣接口，支持三种引擎切换：
- `mock`（默认）：纯 Python + Pillow 轻量合成，**零显卡 / 零模型权重**，供前后端和 Java 业务 1 分钟联调。
- `local_catvton`（M2/M3 已接入女模与男模）：吴昊林本机 RTX 4060 8GB 全离线推理（`bf16 / 768×1024`，单张约 `48s`，峰值显存 `3659 MiB`）。
- `cloud_api`（可选兜底）：云端试衣 API 适配器。

---

## 1. 无 GPU 电脑 1 分钟启动（`mock` 模式，推荐王廷凯使用）

> 建议把虚拟环境建在非系统盘（如 `E:\tryon_local\worker_venv`）或本目录下的 `.venv`（已在 `.gitignore` 中忽略）。

```powershell
cd tryon-worker
python -m venv .venv
.\.venv\Scripts\pip.exe install -i https://pypi.tuna.tsinghua.edu.cn/simple -r requirements.txt
.\run_mock.ps1
```

> 若网络可直连官方源，也可省略 `-i https://pypi.tuna.tsinghua.edu.cn/simple`。

启动后默认监听 `http://127.0.0.1:8091`。

### GPU 真机离线启动（`local_catvton` 模式）

```powershell
cd tryon-worker
.\run_catvton.ps1
```

> 自动定位 `E:\tryon_local\catvton_venv` 并强制开启 `HF_HUB_OFFLINE=1` 与 `E:\tryon_local\cache\` 全 E 盘缓存。

---

## 2. 接口自检命令

健康检查：

```powershell
curl.exe -s http://127.0.0.1:8091/v1/health
```

购物车商品自动去白边抠图（CPU 秒级响应，输出 `512×512` 透明 WebP）：

```powershell
curl.exe -s -D - `
  -F "padding_ratio=0.06" `
  -F "target_size=512" `
  -F "file=@..\src\main\resources\static\assets\tryon\thumbs\C004.webp" `
  http://127.0.0.1:8091/v1/garment/autocrop `
  -o test_autocrop.webp
```

女模单穿上衣生成试衣图（返回透明底 `image/webp`）：

```powershell
curl.exe -s -D - `
  -F "gender=female" `
  -F "slot=top" `
  -F "transparent_bg=true" `
  -F "garment_image=@..\src\main\resources\static\assets\tryon\thumbs\C004.webp" `
  http://127.0.0.1:8091/v1/tryon/generate `
  -o test_female_top.webp
```

---

## 3. 环境变量

| 变量名 | 默认值 | 说明 |
|---|---|---|
| `TRYON_PROVIDER` | `mock` | 引擎模式：`mock` \| `local_catvton` \| `cloud_api` |
| `TRYON_MOCK_DELAY_MS` | `400` | `mock` 模拟推理延迟（毫秒），设为 `0` 可零等待 |
| `TRYON_MAX_UPLOAD_MB` | `5` | 单张上传图片上限（MB） |
| `TRYON_HOST` | `127.0.0.1` | 监听地址（局域网联调可设 `0.0.0.0`） |
| `TRYON_PORT` | `8091` | 监听端口 |
| `TRYON_ASSETS_ROOT` | 自动定位 `../src/main/resources/static/assets` | 内置男女模素体资产目录 |
| `TRYON_CATVTON_ROOT` | `E:\tryon_local\CatVTON` | CatVTON 代码库根目录 |
| `TRYON_CATVTON_MANIFEST` | `E:\tryon_local\models_manifest.json` | 离线权重路径清单 |
| `TRYON_CATVTON_MASKS_DIR` | `E:\tryon_local\masks` | 男女模固定画布与静态双掩码目录 |
| `TRYON_CATVTON_STEPS` | `30` | CatVTON 推理步数 |

---

## 4. 运行自动化契约测试

```powershell
pytest tests/test_api.py -v
```
