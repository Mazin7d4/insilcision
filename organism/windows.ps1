param(
    [Parameter(Mandatory)]
    [ValidateSet('setup', 'bench', 'intervention')]
    [string]$Mode,
    [string]$Output,
    [string]$Replay,
    [ValidateSet('LF', 'LM', 'LH', 'RF', 'RM', 'RH')]
    [string]$Leg = 'LF',
    [ValidateSet(25, 50, 75, 100)]
    [int]$Gain = 25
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
    if (!$Output) {
        $Output = if ($Mode -eq 'intervention') { 'artifacts/organism/intervention' } else { 'artifacts/organism/reference' }
    }
    $options = @('--output', $Output)
    if ($Mode -eq 'intervention') { $options += @('--intervention', '--leg', $Leg, '--gain', $Gain) }
    if ($Replay) { $options += @('--replay', $Replay) }
    & $python (Join-Path $PSScriptRoot 'runner.py') @options
}
