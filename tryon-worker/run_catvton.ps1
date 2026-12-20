$ErrorActionPreference = "Stop"

$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $WorkerDir

$Candidates = @(@(
    $env:TRYON_VENV,
    "E:\tryon_local\catvton_venv"
) | Where-Object { $_ -and (Test-Path (Join-Path $_ "Scripts\python.exe")) })

if ($Candidates.Count -gt 0) {
    $PythonExe = Join-Path $Candidates[0] "Scripts\python.exe"
} else {
    throw "未找到 E:\tryon_local\catvton_venv，请先完成 M2 GPU 环境部署，或通过 TRYON_VENV 指定路径。"
}

$env:TRYON_PROVIDER = "local_catvton"
$env:HF_HOME = "E:\tryon_local\cache\hf"
$env:TORCH_HOME = "E:\tryon_local\cache\torch"
$env:TEMP = "E:\tryon_local\cache\tmp"
$env:TMP = "E:\tryon_local\cache\tmp"
$env:HF_HUB_OFFLINE = "1"
$env:TRANSFORMERS_OFFLINE = "1"
if (-not $env:TRYON_HOST) { $env:TRYON_HOST = "127.0.0.1" }
if (-not $env:TRYON_PORT) { $env:TRYON_PORT = "8091" }

Write-Host "[tryon-worker] Starting offline local_catvton provider with $PythonExe on http://$($env:TRYON_HOST):$($env:TRYON_PORT)"
& $PythonExe -m uvicorn app.main:app --host $env:TRYON_HOST --port $env:TRYON_PORT
