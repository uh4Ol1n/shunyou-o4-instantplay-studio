param(
    [switch]$NoBrowser,
    [switch]$ForceBuild,
    [switch]$SkipBuild,
    [switch]$NoWait
)

$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

$BackendPort = if ($env:SERVER_PORT) { [int]$env:SERVER_PORT } else { 8000 }

$LogsDir = Join-Path $ProjectRoot "logs"
New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null

$BackendOutLog = Join-Path $LogsDir "demo-backend.out.log"
$BackendErrLog = Join-Path $LogsDir "demo-backend.err.log"

$script:BackendProc = $null
$script:CleanedUp   = $false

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
        Start-Sleep -Milliseconds 180
    }
    Write-WarnLine "端口 $Port ($Label) 仍可能处于释放中，继续尝试启动..."
}

function Get-JavaInfo([string]$JavaExe) {
    if (-not $JavaExe -or -not (Test-Path $JavaExe)) {
        return $null
    }
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $lines = & $JavaExe -XshowSettings:properties -version 2>&1
    } catch {
        $ErrorActionPreference = $prevEap
        return $null
    } finally {
        $ErrorActionPreference = $prevEap
    }

    $realHome = $null
    $specVer  = $null
    foreach ($line in $lines) {
        $text = [string]$line
        if (-not $realHome -and $text -match '^\s*java\.home\s*=\s*(.+?)\s*$') {
            $realHome = $Matches[1].Trim()
        } elseif (-not $specVer -and $text -match '^\s*java\.specification\.version\s*=\s*(.+?)\s*$') {
            $specVer = $Matches[1].Trim()
        }
    }
    if ($realHome) {
        $realHome = $realHome.TrimEnd('\', '/')
        if (-not (Test-Path (Join-Path $realHome "bin\java.exe")) -and (Test-Path (Join-Path $realHome "java.exe"))) {
            $realHome = Split-Path -Parent $realHome
        }
    }
    if (-not $realHome -or -not (Test-Path (Join-Path $realHome "bin\java.exe"))) {
        return $null
    }

    $major = 0
    if ($specVer) {
        if ($specVer -match '^1\.(\d+)') {
            $major = [int]$Matches[1]
        } elseif ($specVer -match '^(\d+)') {
            $major = [int]$Matches[1]
        }
    }
    $realJava = Join-Path $realHome "bin\java.exe"
    $hasJavac = Test-Path (Join-Path $realHome "bin\javac.exe")
    return [pscustomobject]@{
        JavaExe  = $realJava
        JavaHome = $realHome
        Major    = $major
        HasJavac = $hasJavac
    }
}

function Find-Java21([bool]$NeedCompile) {
    $candidates = New-Object System.Collections.Generic.List[string]

    # 1. 优先识别随项目携带的便携版 runtime\jdk
    $portableRoot = Join-Path $ProjectRoot "runtime\jdk"
    if (Test-Path $portableRoot) {
        $direct = Join-Path $portableRoot "bin\java.exe"
        if (Test-Path $direct) { $candidates.Add($direct) }
        $subDirs = Get-ChildItem -Path $portableRoot -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
        foreach ($d in $subDirs) {
            $subJava = Join-Path $d.FullName "bin\java.exe"
            if (Test-Path $subJava) { $candidates.Add($subJava) }
        }
    }

    # 2. 当前环境变量 JAVA_HOME
    if ($env:JAVA_HOME) {
        $envJava = Join-Path $env:JAVA_HOME "bin\java.exe"
        if (Test-Path $envJava) { $candidates.Add($envJava) }
    }

    # 3. 常见 Windows JDK 安装目录
    $searchRoots = @(
        (Join-Path $env:LOCALAPPDATA "jdks"),
        (Join-Path $env:USERPROFILE ".jdks"),
        "C:\Program Files\Java",
        "C:\Program Files\Eclipse Adoptium",
        "C:\Program Files\Microsoft",
        "C:\Program Files\Zulu",
        "C:\Program Files\Amazon Corretto",
        "C:\Program Files\BellSoft",
        "C:\Program Files\Semeru"
    )
    foreach ($root in $searchRoots) {
        if ($root -and (Test-Path $root)) {
            $dirs = Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
            foreach ($d in $dirs) {
                $exe = Join-Path $d.FullName "bin\java.exe"
                if (Test-Path $exe) { $candidates.Add($exe) }
            }
        }
    }

    # 4. PATH 中的 java.exe（含 Oracle javapath 垫片，通过 -XshowSettings 还原真实 java.home）
    $pathCmds = Get-Command java.exe -All -ErrorAction SilentlyContinue
    foreach ($cmd in $pathCmds) {
        if ($cmd.Source) { $candidates.Add($cmd.Source) }
    }

    $seenHomes = @{}
    foreach ($exe in $candidates) {
        $info = Get-JavaInfo $exe
        if (-not $info) { continue }
        $key = $info.JavaHome.ToLowerInvariant()
        if ($seenHomes.ContainsKey($key)) { continue }
        $seenHomes[$key] = $true

        if ($info.Major -lt 21) { continue }
        if ($NeedCompile -and -not $info.HasJavac) { continue }
        return $info
    }
    return $null
}

function Install-PortableJava21([bool]$NeedCompile) {
    $imageType  = if ($NeedCompile) { "jdk" } else { "jre" }
    $sizeHint   = if ($NeedCompile) { "约 195 MB" } else { "约 50 MB" }
    $runtimeDir = Join-Path $ProjectRoot "runtime"
    $jdkDir     = Join-Path $runtimeDir "jdk"
    $tmpZip     = Join-Path $runtimeDir ("portable-java21-" + $imageType + ".zip")

    New-Item -ItemType Directory -Path $jdkDir -Force | Out-Null
    Write-WarnLine "本机未检测到满足要求的 Java 21+（需要: $($imageType.ToUpper()) 21）。"
    Write-Host "  正在自动拉取免安装便携版 Temurin $($imageType.ToUpper()) 21 ($sizeHint) 到 runtime\jdk ..." -ForegroundColor Yellow
    Write-Host "  （仅首次需要，无需管理员权限、不修改系统环境变量）" -ForegroundColor DarkGray

    $url = "https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/$imageType/hotspot/normal/eclipse"
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $prevProgress = $ProgressPreference
        $ProgressPreference = "SilentlyContinue"
        try {
            Invoke-WebRequest -Uri $url -OutFile $tmpZip -UseBasicParsing -TimeoutSec 300
        } finally {
            $ProgressPreference = $prevProgress
        }
        Write-Host "  下载完成，正在解压便携版 Java 21..." -ForegroundColor DarkGray
        Expand-Archive -Path $tmpZip -DestinationPath $jdkDir -Force
        Remove-Item -LiteralPath $tmpZip -Force -ErrorAction SilentlyContinue
    } catch {
        Remove-Item -LiteralPath $tmpZip -Force -ErrorAction SilentlyContinue
        throw ("自动下载便携版 Java 21 失败（$($_.Exception.Message)）。" +
               "若赛场无外网，请安装 JDK 21+，或提前将便携版 JDK/JRE 21 解压到 runtime\jdk\ 目录后重试。")
    }

    $found = Find-Java21 -NeedCompile $NeedCompile
    if (-not $found) {
        throw "便携版 Java 21 解压后仍未检测到有效 java.exe，请检查目录: $jdkDir"
    }
    Write-Ok "便携版 Java $($found.Major) 已就绪: $($found.JavaHome)"
    return $found
}

function Test-JarUpToDate([string]$JarPath) {
    if (-not (Test-Path $JarPath)) {
        return $false
    }
    $jarTime = (Get-Item $JarPath).LastWriteTimeUtc
    # Spring Boot 可复现构建会把 JAR 默认时间戳写为 1980-02-01，视为未盖章需重编
    if ($jarTime.Year -lt 2020) {
        return $false
    }
    $pomFile = Join-Path $ProjectRoot "pom.xml"
    if ((Test-Path $pomFile) -and (Get-Item $pomFile).LastWriteTimeUtc -gt $jarTime) {
        return $false
    }
    $srcDir = Join-Path $ProjectRoot "src"
    if (Test-Path $srcDir) {
        $newer = Get-ChildItem -Path $srcDir -Recurse -File -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -notmatch '\\\.' -and $_.LastWriteTimeUtc -gt $jarTime } |
            Select-Object -First 1
        if ($newer) {
            return $false
        }
    }
    return $true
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
            Start-Sleep -Milliseconds 200
        }
    }
    return $false
}

function Stop-ManagedServices {
    if ($script:CleanedUp) { return }
    $script:CleanedUp = $true
    if ($script:BackendProc -and -not $script:BackendProc.HasExited) {
        Write-Host "  正在停止 Java 后端 (PID=$($script:BackendProc.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $script:BackendProc.Id -Force -ErrorAction SilentlyContinue
    }
    Stop-ListeningPort -Port $BackendPort -Label "Java 后端"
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

    # 1. 清理旧进程
    Write-Step "[1/4] 清理旧服务进程 (端口 $BackendPort)"
    Stop-ListeningPort -Port $BackendPort -Label "Java 后端"

    # 2. 双模式判断 JAR 与自动准备 Java 21+
    Write-Step "[2/4] 检测运行环境与后端 JAR"
    $distJar   = Join-Path $ProjectRoot "dist\ootd-game.jar"
    $targetJar = Join-Path $ProjectRoot "target\ootd-game-0.0.1-SNAPSHOT.jar"

    $jarPath     = $targetJar
    $needCompile = $false

    if (-not $ForceBuild -and (Test-Path $distJar)) {
        $jarPath     = $distJar
        $needCompile = $false
        Write-Ok "检测到预构建演示包 dist\ootd-game.jar，启用免编译秒启模式。"
    } elseif ($SkipBuild -and (Test-Path $targetJar)) {
        $jarPath     = $targetJar
        $needCompile = $false
        Write-Ok "跳过编译，复用现有 target JAR。"
    } elseif (-not $ForceBuild -and (Test-JarUpToDate $targetJar)) {
        $jarPath     = $targetJar
        $needCompile = $false
        Write-Ok "检测到 target JAR 已为最新版本，跳过重复打包直接秒启。"
    } else {
        $jarPath     = $targetJar
        $needCompile = $true
        Write-Host "  未找到最新 JAR（或源码已更新），准备使用 JDK 21+ 打包..." -ForegroundColor DarkGray
    }

    $javaInfo = Find-Java21 -NeedCompile $needCompile
    if (-not $javaInfo) {
        $javaInfo = Install-PortableJava21 -NeedCompile $needCompile
    }

    $env:JAVA_HOME = $javaInfo.JavaHome
    $env:PATH      = (Join-Path $javaInfo.JavaHome "bin") + ";" + $env:PATH
    Write-Ok "已锁定 Java $($javaInfo.Major) ($($javaInfo.JavaHome))"

    if ($needCompile) {
        Write-Host "  正在执行 mvnw.cmd package -DskipTests ..." -ForegroundColor Cyan
        & (Join-Path $ProjectRoot "mvnw.cmd") package -DskipTests
        if ($LASTEXITCODE -ne 0) {
            throw "Maven 打包失败（退出码 $LASTEXITCODE），请检查上方报错信息。"
        }
        # 修正 Spring Boot Reproducible Builds 的 1980 默认时间戳，使后续启动可直接秒启跳过重复编译
        if (Test-Path $jarPath) {
            (Get-Item $jarPath).LastWriteTimeUtc = [DateTime]::UtcNow
        }
        Write-Ok "最新 JAR 打包完成: $jarPath"
    }

    if (-not (Test-Path $jarPath)) {
        throw "未找到可执行 JAR 文件: $jarPath"
    }

    # 若本地存在不入库的 .env.local，自动加载 ARK_API_KEY 等演示环境变量（绝不打印明文）
    $dotEnvLocal = Join-Path $ProjectRoot ".env.local"
    if (Test-Path $dotEnvLocal) {
        foreach ($rawLine in (Get-Content -Path $dotEnvLocal -Encoding UTF8 -ErrorAction SilentlyContinue)) {
            $line = $rawLine.Trim()
            if (-not $line -or $line.StartsWith("#")) { continue }
            $eq = $line.IndexOf("=")
            if ($eq -le 0) { continue }
            $k = $line.Substring(0, $eq).Trim()
            $v = $line.Substring($eq + 1).Trim().Trim('"', "'")
            if ($k -and $v -and -not [Environment]::GetEnvironmentVariable($k)) {
                [Environment]::SetEnvironmentVariable($k, $v, "Process")
            }
        }
    }

    # 3. 启动 Java 后端 (8000) — 使用相对路径避免父目录含空格/括号时 PowerShell 5.1 截断参数
    Write-Step "[3/4] 启动 Java 后端服务 (http://127.0.0.1:${BackendPort})"
    $jarRelPath = "target\ootd-game-0.0.1-SNAPSHOT.jar"
    $script:BackendProc = Start-Process -FilePath $javaInfo.JavaExe `
        -ArgumentList @("-jar", $jarRelPath) `
        -WorkingDirectory $ProjectRoot `
        -WindowStyle Hidden `
        -RedirectStandardOutput $BackendOutLog `
        -RedirectStandardError $BackendErrLog `
        -PassThru

    $mirrorUrl      = "http://127.0.0.1:${BackendPort}/mirror.html"
    $adminMirrorUrl = "http://127.0.0.1:${BackendPort}/admin-mirror.html"
    $mallUrl        = "http://127.0.0.1:${BackendPort}/mall.html?mode=api"
    $adminUrl       = "http://127.0.0.1:${BackendPort}/index.html"
    $playUrl        = "http://127.0.0.1:${BackendPort}/play.html?stay=1&mode=api"
    $plazaUrl       = "http://127.0.0.1:${BackendPort}/plaza.html?mode=api"

    if (-not (Wait-HttpReady -Url $mirrorUrl -TimeoutSec 45 -WatchProc $script:BackendProc)) {
        Write-Host ""
        Write-Host "  [ERROR] 后端启动失败或超时，日志尾部：" -ForegroundColor Red
        if (Test-Path $BackendErrLog) { Get-Content $BackendErrLog -Tail 30 }
        if (Test-Path $BackendOutLog) { Get-Content $BackendOutLog -Tail 30 }
        throw "Java 后端未能在 45 秒内就绪。"
    }
    Write-Ok "Java 后端已就绪 (PID=$($script:BackendProc.Id))"

    # 4. 打开演示页面：双屏运营工作台 -> 单屏商城 -> 三屏实时投影置前
    Write-Step "[4/4] 打开演示页面（双屏运营工作台 + 单屏商城 + 三屏实时投影置前）"
    if (-not $NoBrowser) {
        Start-Process $adminMirrorUrl
        Start-Sleep -Milliseconds 450
        Start-Process $mallUrl
        Start-Sleep -Milliseconds 550
        Start-Process $mirrorUrl
        Write-Ok "已依次打开双屏运营工作台、单屏商城与三屏实时投影页（当前激活页：三屏投影）。"
    } else {
        Write-Host "  已启用 -NoBrowser，跳过自动打开浏览器。" -ForegroundColor DarkGray
    }

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host "  服务已运行中！直接开始演示即可：" -ForegroundColor Green
    Write-Host "    三屏投影（前台）: $mirrorUrl" -ForegroundColor White
    Write-Host "    双屏运营工作台  : $adminMirrorUrl" -ForegroundColor White
    Write-Host "    单屏商城首页    : $mallUrl" -ForegroundColor White
    Write-Host "    单屏运营工作台  : $adminUrl" -ForegroundColor DarkGray
    Write-Host "    单屏虚拟试穿    : $playUrl" -ForegroundColor DarkGray
    Write-Host "    单屏穿搭广场    : $plazaUrl" -ForegroundColor DarkGray
    Write-Host "    三屏投影操作    : 点顶部按钮选当前标签页共享，即 60fps 直投左右屏（第1个礼盒必中一等奖）" -ForegroundColor Cyan
    Write-Host "    辅助快捷键      : P=开启投影  1=商城  2=试穿  3=广场  M=切换api/mock  R=重置" -ForegroundColor DarkGray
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
