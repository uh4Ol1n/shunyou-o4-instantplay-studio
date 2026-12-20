$ErrorActionPreference = "Stop"

$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $WorkerDir

$Candidates = @(@(
    $env:TRYON_VENV,
    "E:\tryon_local\worker_venv",
    (Join-Path $WorkerDir ".venv")
) | Where-Object { $_ -and (Test-Path (Join-Path $_ "Scripts\python.exe")) })

if ($Candidates.Count -gt 0) {
    $PythonExe = Join-Path $Candidates[0] "Scripts\python.exe"
} else {
    $PythonExe = "python"
}

$env:TRYON_PROVIDER = "mock"
if (-not $env:TRYON_HOST) { $env:TRYON_HOST = "127.0.0.1" }
if (-not $env:TRYON_PORT) { $env:TRYON_PORT = "8091" }

Write-Host "[tryon-worker] Starting mock provider with $PythonExe on http://$($env:TRYON_HOST):$($env:TRYON_PORT)"
& $PythonExe -m uvicorn app.main:app --host $env:TRYON_HOST --port $env:TRYON_PORT
