$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "proof_archive"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$ts = Get-Date -Format "yyyyMMdd_HHmmss"
$outFile = Join-Path $outDir "evidence_manifest_$ts.json"

$targets = @("src", "docs", "LICENSE", "pom.xml")
$entries = @()

foreach ($t in $targets) {
    $full = Join-Path $root $t
    if (-not (Test-Path $full)) { continue }
    if ((Get-Item $full).PSIsContainer) {
        Get-ChildItem -Path $full -Recurse -File | Sort-Object FullName | ForEach-Object {
            $rel = $_.FullName.Substring($root.Length + 1).Replace("\", "/")
            $hash = (Get-FileHash -Path $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
            $entries += [PSCustomObject]@{
                path = $rel
                bytes = $_.Length
                sha256 = $hash
            }
        }
    } else {
        $item = Get-Item $full
        $rel = $item.FullName.Substring($root.Length + 1).Replace("\", "/")
        $hash = (Get-FileHash -Path $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        $entries += [PSCustomObject]@{
            path = $rel
            bytes = $item.Length
            sha256 = $hash
        }
    }
}

$gitHead = ""
try {
    Push-Location $root
    $gitHead = (git rev-parse HEAD 2>$null)
    Pop-Location
} catch {}

$manifest = [PSCustomObject]@{
    team = "瞬游工坊"
    generated_at = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssK")
    git_head = $gitHead
    file_count = $entries.Count
    files = $entries
}

$manifest | ConvertTo-Json -Depth 5 | Set-Content -Path $outFile -Encoding UTF8
Write-Output "已生成原创指纹存证清单: $outFile (共 $($entries.Count) 个文件)"
