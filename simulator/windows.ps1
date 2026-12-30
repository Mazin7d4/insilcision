param(
    [Parameter(Mandatory)]
    [ValidateSet('setup', 'smoke', 'experiment', 'replay', 'studio', 'topology', 'ca1', 'probe', 'indentation')]
    [string]$Mode,
    [string]$Output,
    [string]$Trace,
    [string]$Volume,
    [switch]$HalfStep,
    [int]$YoungPa = 1500,
    [ValidateRange(1, 65535)]
    [int]$Port = 8765
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $repo '.cache/m1'
$upstream = Join-Path $runtime 'sofa_env'
$venv = Join-Path $runtime 'venv'
$python = Join-Path $venv 'Scripts/python.exe'
$asset = 'SOFA_v24.06.00_Win64'
$archive = Join-Path $runtime "$asset.zip"
$sofa = Join-Path $runtime "sofa/$asset"
$revision = '85bf7e05dd088b824794dda0046679df13b13e6e'
$sha256 = '06c704106d68174ed290e9db218508847a8ba72295a9f5c4faabe83d2bd946b1'
$patches = @('sofa-env-tracking-rng.patch', 'sofa-env-windows-paths.patch')

if ($Mode -eq 'setup') {
    New-Item -ItemType Directory -Force $runtime | Out-Null
    $env:UV_CACHE_DIR = Join-Path $repo '.cache/uv'
    $env:UV_PYTHON_INSTALL_DIR = Join-Path $repo '.cache/python'
    if (!(Test-Path $archive)) {
        curl.exe --fail --location --retry 2 --output "$archive.part" "https://github.com/sofa-framework/sofa/releases/download/v24.06.00/$asset.zip"
        Move-Item -LiteralPath "$archive.part" -Destination $archive
    }
    if ((Get-FileHash -Algorithm SHA256 $archive).Hash -ne $sha256) {
        throw "SOFA ZIP checksum differs from the published checksum at $archive"
    }
    $extractMarker = Join-Path $sofa '.insilcision-archive-sha256'
    if (!(Test-Path $extractMarker) -or (Get-Content $extractMarker) -ne $sha256) {
        $extractDir = Join-Path $runtime 'sofa'
        New-Item -ItemType Directory -Force $extractDir | Out-Null
        tar.exe -xf $archive -C $extractDir
        Set-Content -LiteralPath $extractMarker -Value $sha256
    }
    if (!(Test-Path (Join-Path $upstream '.git'))) {
        git clone --no-checkout --config core.autocrlf=false https://github.com/ScheiklP/sofa_env.git $upstream
        git -C $upstream checkout --detach $revision
    }
    if ((git -C $upstream rev-parse HEAD) -ne $revision) {
        throw "SOFA_ENV checkout must be at $revision"
    }
    foreach ($patch in $patches) {
        $patchPath = Join-Path $PSScriptRoot $patch
        # git apply uses its exit status to indicate that a patch is absent.
        $PSNativeCommandUseErrorActionPreference = $false
        git -C $upstream -c core.autocrlf=false apply --reverse --check $patchPath 2>$null
        $alreadyApplied = $LASTEXITCODE -eq 0
        $PSNativeCommandUseErrorActionPreference = $true
        if (!$alreadyApplied) {
            git -C $upstream -c core.autocrlf=false apply $patchPath
        }
    }
    uv python install 3.10.15
    if (!(Test-Path $python)) {
        uv venv --python 3.10.15 $venv
    }
    uv pip sync --python $python (Join-Path $PSScriptRoot 'requirements-win-x64.txt')
    Write-Output "Isolated SOFA runtime prepared at $runtime"
    return
}

if (!(Test-Path $python) -or !(Test-Path $sofa) -or !(Test-Path $upstream)) {
    throw 'Run simulator/windows.ps1 setup first.'
}
if ((git -C $upstream rev-parse HEAD) -ne $revision) {
    throw "SOFA_ENV checkout must be at $revision"
}
$expectedDiff = ($patches | ForEach-Object { (Get-Content (Join-Path $PSScriptRoot $_) -Raw).Trim() }) -join "`n"
$observedDiff = ((git -C $upstream -c core.autocrlf=false -c core.abbrev=7 diff HEAD) -join "`n").Trim()
if (($expectedDiff -replace "`r", '') -ne $observedDiff) {
    throw 'The SOFA_ENV checkout differs from the pinned revision plus its recorded patches.'
}
$env:SOFA_ROOT = $sofa
$env:SOFAPYTHON3_ROOT = Join-Path $sofa 'plugins/SofaPython3'
$env:PYTHONPATH = "$(Join-Path $env:SOFAPYTHON3_ROOT 'lib/python3/site-packages');$upstream"
$env:PATH = "$(Join-Path $sofa 'bin');$(Join-Path $env:SOFAPYTHON3_ROOT 'bin');$env:PATH"
$env:NUMBA_CACHE_DIR = Join-Path $runtime 'numba'
$env:PYTHONNOUSERSITE = '1'
$env:PYTHONFAULTHANDLER = '1'

if ($Mode -eq 'smoke') {
    & $python (Join-Path $PSScriptRoot 'experiment.py') --smoke
} elseif ($Mode -eq 'experiment') {
    if (!$Output) { $Output = 'artifacts/m1' }
    & $python (Join-Path $PSScriptRoot 'experiment.py') --output $Output
} elseif ($Mode -eq 'replay') {
    if (!$Trace) { throw 'Pass an exported Studio JSON file with -Trace.' }
    if (!$Output) { $Output = 'artifacts/studio-replay' }
    & $python (Join-Path $PSScriptRoot 'experiment.py') --replay $Trace --output $Output
} elseif ($Mode -eq 'topology') {
    if (!$Output) { $Output = 'artifacts/m4/topology-audit.json' }
    & $python (Join-Path $PSScriptRoot 'topology_audit.py') $Output
} elseif ($Mode -eq 'ca1') {
    if (!$Volume) { $Volume = 'artifacts/m4/ca1-volume.npz' }
    if (!$Output) { $Output = 'artifacts/m4/ca1-fem' }
    & $python (Join-Path $PSScriptRoot 'ca1_fem.py') $Volume $Output
} elseif ($Mode -eq 'probe') {
    if (!$Volume) { $Volume = 'artifacts/m5/ca1-probe-volume.npz' }
    if (!$Output) { $Output = 'artifacts/m5/probe-bench' }
    $step = if ($HalfStep) { '0.0025' } else { '0.005' }
    & $python (Join-Path $PSScriptRoot 'probe_bench.py') $Volume $Output --dt $step --young-pa $YoungPa
} elseif ($Mode -eq 'indentation') {
    if (!$Volume) { $Volume = 'artifacts/m5/ca1-probe-volume.npz' }
    if (!$Output) { $Output = 'artifacts/m5/indentation' }
    $indentationOptions = @($Volume, $Output)
    if ($Trace) { $indentationOptions += @('--trace', $Trace) }
    & $python (Join-Path $PSScriptRoot 'probe_indentation.py') @indentationOptions
} else {
    $studioOptions = @('--port', $Port)
    if ($Volume) { $studioOptions += @('--probe-volume', $Volume) }
    & $python (Join-Path $PSScriptRoot 'serve.py') @studioOptions
}
