param(
    [switch]$NoBrowser,
    [switch]$SkipBuild,
    [switch]$NoWait
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

$BackendPort = if ($env:SERVER_PORT) { [int]$env:SERVER_PORT } else { 8000 }
$WorkerPort  = if ($env:TRYON_PORT)  { [int]$env:TRYON_PORT }  else { 8091 }
$WorkerHost  = if ($env:TRYON_HOST)  { $env:TRYON_HOST }       else { "127.0.0.1" }

$LogsDir = Join-Path $ProjectRoot "logs"
New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null

$WorkerOutLog  = Join-Path $LogsDir "demo-tryon-worker.out.log"
$WorkerErrLog  = Join-Path $LogsDir "demo-tryon-worker.err.log"
$BackendOutLog = Join-Path $LogsDir "demo-backend.out.log"
$BackendErrLog = Join-Path $LogsDir "demo-backend.err.log"

$script:WorkerProc  = $null
$script:BackendProc = $null

function Write-Step([string]$Msg) {
    Write-Host ""
    Write-Host "==> $Msg" -ForegroundColor Cyan
}

function Write-Ok([string]$Msg) {
    Write-Host "  [OK] $Msg" -ForegroundColor Green
}

function Write-WarnLine([string]$Msg) {
    Write-Host "  [WARN] $Msg" -ForegroundColor Yellow
}

function Stop-ListeningPort([int]$Port, [string]$Label) {
    $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if (-not $conns) {
        Write-Host "  端口 $Port ($Label) 当前空闲。" -ForegroundColor DarkGray
        return
    }
    $pids = @($conns | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -gt 0 })
    foreach ($procId in $pids) {
        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
        $name = if ($proc) { $proc.ProcessName } else { "unknown" }
        Write-Host "  正在停止占用端口 $Port ($Label) 的旧进程: PID=$procId ($name)..." -ForegroundColor Yellow
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
    }
    $deadline = (Get-Date).AddSeconds(6)
    while ((Get-Date) -lt $deadline) {
        $still = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if (-not $still) {
            Write-Ok "端口 $Port ($Label) 已释放。"
            return
        }
        Start-Sleep -Milliseconds 250
    }
    Write-WarnLine "端口 $Port ($Label) 仍可能处于释放中，继续尝试启动..."
}

function Resolve-JavaExecutable {
    $candidates = @()
    if ($env:JAVA_HOME) {
        $candidates += (Join-Path $env:JAVA_HOME "bin\java.exe")
    }
    $localJdks = Join-Path $env:LOCALAPPDATA "jdks"
    if (Test-Path $localJdks) {
        $jdkDirs = Get-ChildItem -Path $localJdks -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
        foreach ($d in $jdkDirs) {
            $candidates += (Join-Path $d.FullName "bin\java.exe")
        }
    }
    $cmdJava = Get-Command java.exe -ErrorAction SilentlyContinue
    if ($cmdJava -and $cmdJava.Source) {
        $candidates += $cmdJava.Source
    }
    foreach ($exe in $candidates) {
        if ($exe -and (Test-Path $exe)) {
            return $exe
        }
    }
    throw "未找到可用的 java.exe，请安装 JDK 21+ 或配置 JAVA_HOME。"
}

function Test-WorkerPython([string]$PythonExe) {
    if (-not $PythonExe) { return $false }
    if ($PythonExe -ne "python" -and -not (Test-Path $PythonExe)) { return $false }
    try {
        & $PythonExe -c "import fastapi, uvicorn" 2>$null | Out-Null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

function Resolve-WorkerPython {
    $workerDir = Join-Path $ProjectRoot "tryon-worker"
    $parentDir = Split-Path -Parent $ProjectRoot
    $candidates = @()
    if ($env:TRYON_VENV) {
        $candidates += (Join-Path $env:TRYON_VENV "Scripts\python.exe")
    }
    $candidates += (Join-Path $workerDir ".venv\Scripts\python.exe")
    $candidates += (Join-Path $parentDir "旧库\shunyou-o4-instantplay-studio\tryon-worker\.venv\Scripts\python.exe")
    $candidates += "python"

    foreach ($cand in $candidates) {
        if (Test-WorkerPython $cand) {
            return $cand
        }
    }
    return $null
}

function Wait-HttpReady([string]$Url, [int]$TimeoutSec, [System.Diagnostics.Process]$WatchProc) {
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        if ($WatchProc -and $WatchProc.HasExited) {
            return $false
        }
        try {
            $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400) {
                return $true
            }
        } catch {
            Start-Sleep -Milliseconds 400
        }
    }
    return $false
}

function Stop-ManagedServices {
    if ($script:BackendProc -and -not $script:BackendProc.HasExited) {
        Write-Host "  正在停止 Java 后端 (PID=$($script:BackendProc.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $script:BackendProc.Id -Force -ErrorAction SilentlyContinue
    }
    if ($script:WorkerProc -and -not $script:WorkerProc.HasExited) {
        Write-Host "  正在停止 tryon-worker Mock (PID=$($script:WorkerProc.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $script:WorkerProc.Id -Force -ErrorAction SilentlyContinue
    }
    # 兜底清理 venv launcher 派生出的真实监听子进程
    Stop-ListeningPort -Port $BackendPort -Label "Java 后端"
    Stop-ListeningPort -Port $WorkerPort  -Label "tryon-worker"
}

$null = Register-EngineEvent -SourceIdentifier PowerShell.Exiting -Action {
    if (-not $NoWait) {
        Stop-ManagedServices
    }
}

try {
    Write-Host "============================================================" -ForegroundColor Magenta
    Write-Host "  瞬游工坊 · OOTD 穿搭猜价小游戏 一键启动演示" -ForegroundColor Magenta
    Write-Host "  工作目录: $ProjectRoot" -ForegroundColor DarkGray
    Write-Host "============================================================" -ForegroundColor Magenta

    # 1. 强制清理旧进程
    Write-Step "[1/5] 清理旧服务进程 (端口 $BackendPort / $WorkerPort)"
    Stop-ListeningPort -Port $BackendPort -Label "Java 后端"
    Stop-ListeningPort -Port $WorkerPort  -Label "tryon-worker"

    # 2. 强制重新打包最新 JAR
    $javaExe = Resolve-JavaExecutable
    if (-not $env:JAVA_HOME) {
        $env:JAVA_HOME = Split-Path -Parent (Split-Path -Parent $javaExe)
    }
    $jarPath = Join-Path $ProjectRoot "target\ootd-game-0.0.1-SNAPSHOT.jar"

    if (-not $SkipBuild) {
        Write-Step "[2/5] 重新打包最新后端 JAR (mvnw package -DskipTests)"
        Write-Host "  使用 JDK: $javaExe" -ForegroundColor DarkGray
        & (Join-Path $ProjectRoot "mvnw.cmd") package -DskipTests
        if ($LASTEXITCODE -ne 0) {
            throw "Maven 打包失败（退出码 $LASTEXITCODE），请检查上方报错信息。"
        }
        Write-Ok "最新 JAR 打包完成: $jarPath"
    } else {
        Write-Step "[2/5] 跳过打包，直接使用现有 JAR"
    }

    if (-not (Test-Path $jarPath)) {
        throw "未找到目标 JAR 文件: $jarPath"
    }

    # 3. 启动 tryon-worker Mock (8091)
    Write-Step "[3/5] 启动 tryon-worker Mock 服务 (http://${WorkerHost}:${WorkerPort})"
    $workerDir = Join-Path $ProjectRoot "tryon-worker"
    $workerPy  = Resolve-WorkerPython
    if ($workerPy -and (Test-Path $workerDir)) {
        Write-Host "  Python 环境: $workerPy" -ForegroundColor DarkGray
        $env:TRYON_PROVIDER = "mock"
        $env:TRYON_HOST     = $WorkerHost
        $env:TRYON_PORT     = [string]$WorkerPort
        $script:WorkerProc = Start-Process -FilePath $workerPy `
            -ArgumentList @("-m", "uvicorn", "app.main:app", "--host", $WorkerHost, "--port", "$WorkerPort") `
            -WorkingDirectory $workerDir `
            -WindowStyle Hidden `
            -RedirectStandardOutput $WorkerOutLog `
            -RedirectStandardError $WorkerErrLog `
            -PassThru
        $workerUrl = "http://${WorkerHost}:${WorkerPort}/v1/health"
        if (Wait-HttpReady -Url $workerUrl -TimeoutSec 20 -WatchProc $script:WorkerProc) {
            Write-Ok "tryon-worker Mock 已就绪 (PID=$($script:WorkerProc.Id)) -> $workerUrl"
        } else {
            Write-WarnLine "tryon-worker Mock 启动超时或异常，请查看日志: $WorkerErrLog（不影响 8000 主服务启动）"
        }
    } else {
        Write-WarnLine "未找到已安装 fastapi/uvicorn 的 Python 环境，已跳过 8091 tryon-worker。"
        Write-Host "  提示：如需启用商家上传换装 Mock，请执行：" -ForegroundColor DarkGray
        Write-Host "    python -m venv tryon-worker\.venv; .\tryon-worker\.venv\Scripts\pip install -r tryon-worker\requirements.txt" -ForegroundColor DarkGray
    }

    # 4. 启动 Java 后端 (8000)
    Write-Step "[4/5] 启动 Java 后端服务 (http://127.0.0.1:${BackendPort})"
    $script:BackendProc = Start-Process -FilePath $javaExe `
        -ArgumentList @("-jar", $jarPath) `
        -WorkingDirectory $ProjectRoot `
        -WindowStyle Hidden `
        -RedirectStandardOutput $BackendOutLog `
        -RedirectStandardError $BackendErrLog `
        -PassThru

    $mallUrl  = "http://127.0.0.1:${BackendPort}/mall.html?mode=api"
    $adminUrl = "http://127.0.0.1:${BackendPort}/index.html"
    $playUrl  = "http://127.0.0.1:${BackendPort}/play.html?stay=1&mode=api"
    $plazaUrl = "http://127.0.0.1:${BackendPort}/plaza.html?mode=api"

    if (-not (Wait-HttpReady -Url $mallUrl -TimeoutSec 45 -WatchProc $script:BackendProc)) {
        Write-Host ""
        Write-Host "  [ERROR] 后端启动失败或超时，错误日志尾部：" -ForegroundColor Red
        if (Test-Path $BackendErrLog) { Get-Content $BackendErrLog -Tail 30 }
        if (Test-Path $BackendOutLog) { Get-Content $BackendOutLog -Tail 30 }
        throw "Java 后端未能在 45 秒内就绪。"
    }
    Write-Ok "Java 后端已就绪 (PID=$($script:BackendProc.Id))"

    # 5. 按顺序打开浏览器：先开运营工作台，再开商城首页（确保演示第一眼看到商城页面）
    Write-Step "[5/5] 打开演示页面（商城首页置前 + 运营工作台）"
    if (-not $NoBrowser) {
        Start-Process $adminUrl
        Start-Sleep -Milliseconds 1200
        Start-Process $mallUrl
        Write-Ok "已依次打开运营工作台与商城首页（当前激活页：商城首页）。"
    } else {
        Write-Host "  已启用 -NoBrowser，跳过自动打开浏览器。" -ForegroundColor DarkGray
    }

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host "  全部服务已运行中！直接开始演示即可：" -ForegroundColor Green
    Write-Host "    商城首页（前台）: $mallUrl" -ForegroundColor White
    Write-Host "    运营工作台      : $adminUrl" -ForegroundColor White
    Write-Host "    虚拟试穿小游戏  : $playUrl" -ForegroundColor DarkGray
    Write-Host "    穿搭广场        : $plazaUrl" -ForegroundColor DarkGray
    if ($script:WorkerProc -and -not $script:WorkerProc.HasExited) {
        Write-Host "    tryon-worker    : http://${WorkerHost}:${WorkerPort}/v1/health (Mock)" -ForegroundColor DarkGray
    }
    Write-Host "    日志文件目录    : $LogsDir" -ForegroundColor DarkGray
    Write-Host "============================================================" -ForegroundColor Green

    if ($NoWait) {
        Write-Host "已启用 -NoWait，服务保持后台运行并退出启动脚本。" -ForegroundColor Yellow
        exit 0
    }

    Write-Host ""
    Write-Host "  按 Ctrl+C 或直接关闭本窗口即可停止服务..." -ForegroundColor Yellow
    while ($true) {
        Start-Sleep -Seconds 2
        if ($script:BackendProc -and $script:BackendProc.HasExited) {
            Write-WarnLine "检测到 Java 后端已意外退出（ExitCode=$($script:BackendProc.ExitCode)），详情请查看: $BackendErrLog"
            break
        }
    }
} finally {
    if (-not $NoWait) {
        Write-Host ""
        Write-Host "正在停止本次启动的服务..." -ForegroundColor Yellow
        Stop-ManagedServices
        Write-Host "服务已停止。" -ForegroundColor Green
    }
}
