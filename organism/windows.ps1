param(
    [Parameter(Mandatory)]
    [ValidateSet('setup', 'bench')]
    [string]$Mode,
    [string]$Output = 'artifacts/organism/reference',
    [string]$Replay
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $repo '.cache/organism'
$env:UV_PROJECT_ENVIRONMENT = Join-Path $runtime 'venv'
$env:UV_CACHE_DIR = Join-Path $repo '.cache/uv'
$env:UV_PYTHON_INSTALL_DIR = Join-Path $repo '.cache/python'
$env:NUMBA_CACHE_DIR = Join-Path $runtime 'numba'
$env:MPLCONFIGDIR = Join-Path $runtime 'mpl'
$env:PYTHONNOUSERSITE = '1'
Remove-Item Env:PYTHONPATH -ErrorAction SilentlyContinue

if ($Mode -eq 'setup') {
    uv sync --project $PSScriptRoot --python 3.14.5 --locked
} else {
    $python = Join-Path $env:UV_PROJECT_ENVIRONMENT 'Scripts/python.exe'
    if (!(Test-Path -LiteralPath $python)) { throw 'Run organism/windows.ps1 setup first.' }
    $options = @('--output', $Output)
    if ($Replay) { $options += @('--replay', $Replay) }
    & $python (Join-Path $PSScriptRoot 'runner.py') @options
}
