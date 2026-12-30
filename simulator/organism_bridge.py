"""Local Studio transport for the separate, pinned native Organism runtime."""

import gzip
import json
import os
import subprocess
from pathlib import Path
from threading import Lock


class OrganismBridge:
    def __init__(self, repo: Path) -> None:
        self.runtime = repo / ".cache/organism"
        self.python = self.runtime / "venv/Scripts/python.exe"
        self.runner = repo / "organism/runner.py"
        self.process = None
        self.lock = Lock()
        self.asset = None

    def start(self) -> None:
        if not self.python.is_file():
            raise FileNotFoundError("Prepare the Organism runtime with organism/windows.ps1 setup.")
        env = os.environ.copy()
        sofa = env.pop("SOFA_ROOT", "")
        env.pop("SOFAPYTHON3_ROOT", None)
        env.pop("PYTHONPATH", None)
        if sofa:
            prefix = os.path.normcase(os.path.normpath(sofa)) + os.sep
            env["PATH"] = os.pathsep.join(
                path
                for path in env.get("PATH", "").split(os.pathsep)
                if not os.path.normcase(os.path.normpath(path)).startswith(prefix)
            )
        env.update(
            PYTHONNOUSERSITE="1",
            NUMBA_CACHE_DIR=str(self.runtime / "numba"),
            MPLCONFIGDIR=str(self.runtime / "mpl"),
        )
        self.process = subprocess.Popen(
            [str(self.python), "-u", str(self.runner), "--worker"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            env=env,
        )
        self.asset = None

    def request(self, operation: str, payload: dict | None = None) -> tuple[int, bytes, bool]:
        with self.lock:
            if self.process is None or self.process.poll() is not None:
                self.close()
                self.start()
            if operation == "asset" and self.asset is not None:
                return 200, self.asset, True

            request = {**(payload or {}), "operation": operation}
            try:
                self.process.stdin.write(json.dumps(request, allow_nan=False).encode() + b"\n")
                self.process.stdin.flush()
                response = self.process.stdout.readline()
            except OSError as error:
                self.close()
                raise RuntimeError("The native Organism worker stopped.") from error
            if not response:
                self.close()
                raise RuntimeError("The native Organism worker stopped.")
            status = json.loads(response).get("status", 200)
            if operation == "asset" and status == 200:
                self.asset = gzip.compress(response, compresslevel=3, mtime=0)
                return status, self.asset, True
            return status, response, False

    def close(self) -> None:
        if self.process is not None:
            process, self.process = self.process, None
            if process.poll() is None:
                process.terminate()
            process.wait()
            process.stdin.close()
            process.stdout.close()
