"""Host and simulator diagnostics used by the CLI."""

from __future__ import annotations

import importlib.util
import os
import platform
import shutil
import subprocess
import sys
from dataclasses import asdict, dataclass
from pathlib import Path


@dataclass(frozen=True)
class Check:
    """One diagnostic result with an actionable explanation."""

    name: str
    status: str
    detail: str
    required_for_core: bool = False

    def as_dict(self) -> dict[str, str | bool]:
        return asdict(self)


def _command_version(command: str, arguments: list[str]) -> str | None:
    executable = shutil.which(command)
    if executable is None:
        return None
    try:
        result = subprocess.run(
            [executable, *arguments],
            capture_output=True,
            check=False,
            text=True,
            timeout=5,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    output = (result.stdout or result.stderr).strip().splitlines()
    return output[0] if output and result.returncode == 0 else None


def _module_check(module: str, *, core: bool = False) -> Check:
    available = importlib.util.find_spec(module) is not None
    return Check(
        name=f"python-module:{module}",
        status="pass" if available else ("fail" if core else "warn"),
        detail="importable" if available else "not importable in this Python environment",
        required_for_core=core,
    )


def collect_checks(path: Path | None = None) -> list[Check]:
    """Collect deterministic, non-mutating checks for the current runtime."""

    working_path = (path or Path.cwd()).resolve()
    python_supported = sys.version_info >= (3, 11)
    checks = [
        Check(
            name="operating-system",
            status="pass",
            detail=f"{platform.system()} {platform.release()} ({platform.machine()})",
        ),
        Check(
            name="python",
            status="pass" if python_supported else "fail",
            detail=f"{platform.python_version()} at {sys.executable}",
            required_for_core=True,
        ),
    ]

    for command, arguments, core in (
        ("uv", ["--version"], True),
        ("git", ["--version"], True),
        ("cmake", ["--version"], False),
    ):
        version = _command_version(command, arguments)
        checks.append(
            Check(
                name=f"command:{command}",
                status="pass" if version else ("fail" if core else "warn"),
                detail=version or "not found on PATH",
                required_for_core=core,
            )
        )

    for module in ("typer", "pydantic"):
        checks.append(_module_check(module, core=True))
    for module in ("numpy", "scipy", "Sofa", "SofaRuntime", "sofa_env"):
        checks.append(_module_check(module))

    sofa_root = os.environ.get("SOFA_ROOT")
    checks.append(
        Check(
            name="sofa-runtime",
            status="pass" if sofa_root and Path(sofa_root).is_dir() else "warn",
            detail=(
                f"SOFA_ROOT={Path(sofa_root).resolve()}"
                if sofa_root and Path(sofa_root).is_dir()
                else "SOFA_ROOT is unset or does not name a directory; install a pinned SOFA build"
            ),
        )
    )

    if platform.system() == "Windows":
        wsl_version = _command_version("wsl", ["--status"])
        checks.append(
            Check(
                name="wsl2",
                status="pass" if wsl_version else "warn",
                detail=wsl_version
                or "WSL is not initialized; see the native Windows simulator instructions",
            )
        )

    gpu = _command_version(
        "nvidia-smi",
        ["--query-gpu=name,memory.total", "--format=csv,noheader"],
    )
    checks.append(
        Check(
            name="nvidia-gpu",
            status="pass" if gpu else "warn",
            detail=gpu or "NVIDIA GPU runtime not detected (not required for the core CLI)",
        )
    )

    try:
        disk = shutil.disk_usage(working_path)
        free_gib = disk.free / 1024**3
        checks.append(
            Check(
                name="disk-space",
                status="pass" if free_gib >= 20 else "warn",
                detail=f"{free_gib:.1f} GiB free at {working_path.anchor}; 20 GiB recommended",
            )
        )
    except OSError as error:
        checks.append(Check("disk-space", "warn", f"could not inspect disk: {error}"))

    return checks


def core_is_ready(checks: list[Check]) -> bool:
    """Return whether every mandatory core check passed."""

    return all(check.status == "pass" for check in checks if check.required_for_core)


def simulator_is_ready(checks: list[Check]) -> bool:
    """Return whether both SOFA Python bindings and sofa_env are importable."""

    statuses = {check.name: check.status for check in checks}
    return all(
        statuses.get(name) == "pass"
        for name in ("python-module:Sofa", "python-module:SofaRuntime", "python-module:sofa_env")
    )
