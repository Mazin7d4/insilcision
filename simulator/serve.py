"""Serve Studio and the local precision-cutting session on loopback."""

import argparse
import json
import traceback
from concurrent.futures import ThreadPoolExecutor
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from atlas import AtlasPack
from organism_bridge import OrganismBridge

STUDIO = Path(__file__).resolve().parents[1] / "studio"
STATIC = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/atlas": ("atlas.html", "text/html; charset=utf-8"),
    "/atlas.css": ("atlas.css", "text/css; charset=utf-8"),
    "/atlas.js": ("atlas.js", "text/javascript; charset=utf-8"),
    "/atlas-view.js": ("atlas-view.js", "text/javascript; charset=utf-8"),
    "/probe": ("probe.html", "text/html; charset=utf-8"),
    "/probe.css": ("probe.css", "text/css; charset=utf-8"),
    "/probe.js": ("probe.js", "text/javascript; charset=utf-8"),
    "/probe-view.js": ("probe-view.js", "text/javascript; charset=utf-8"),
    "/organism": ("organism.html", "text/html; charset=utf-8"),
    "/organism.css": ("organism.css", "text/css; charset=utf-8"),
    "/organism.js": ("organism.js", "text/javascript; charset=utf-8"),
    "/organism-view.js": ("organism-view.js", "text/javascript; charset=utf-8"),
    "/organism/intervention": ("intervention.html", "text/html; charset=utf-8"),
    "/intervention.css": ("intervention.css", "text/css; charset=utf-8"),
    "/intervention.js": ("intervention.js", "text/javascript; charset=utf-8"),
    "/studio.css": ("studio.css", "text/css; charset=utf-8"),
    "/studio.js": ("studio.js", "text/javascript; charset=utf-8"),
    "/viewport.js": ("viewport.js", "text/javascript; charset=utf-8"),
    "/three/three.module.js": ("node_modules/three/build/three.module.js", "text/javascript"),
    "/three/three.core.js": ("node_modules/three/build/three.core.js", "text/javascript"),
    "/three/OrbitControls.js": (
        "node_modules/three/examples/jsm/controls/OrbitControls.js",
        "text/javascript",
    ),
}
MAX_FRAMES = 240


class Conflict(Exception):
    pass


class Lab:
    def __init__(self) -> None:
        self.session = None
        self.run = 0
        self.current = None

    def reset(self) -> dict:
        from precision import PrecisionSession

        if self.session is None:
            self.session = PrecisionSession()
        self.current = None
        state = self.session.reset()
        self.run += 1
        self.current = state
        return self.state()

    def state(self) -> dict:
        from precision import BASELINE, CONFIG

        if self.session is None:
            return self.reset()
        if self.current is None:
            raise Conflict("The simulator needs a reset.")
        return {
            "run": self.run,
            "state": self.current,
            "path": self.session.reference_path,
            "config": CONFIG,
            "baseline": BASELINE,
            "max_frames": MAX_FRAMES,
        }

    def step(self, request: dict) -> dict:
        from precision import action_vector

        action = request.get("action")
        action_vector(action)
        if self.current is None or (request.get("run"), request.get("frame")) != (
            self.run,
            self.current["frame"],
        ):
            raise Conflict("The session changed. Reload Studio or reset to start a new run.")
        if self.current["finished"] or self.current["frame"] >= MAX_FRAMES:
            raise Conflict("The run is complete. Reset to continue.")
        self.current = None
        self.current = self.session.step(action)
        return {"run": self.run, "state": self.current}

    def close(self) -> None:
        if self.session is not None:
            self.session.close()


class ProbeLab:
    def __init__(self, volume: Path) -> None:
        self.volume = volume
        self.session = None
        self.current = None
        self.run = 0

    def state(self) -> dict:
        if self.session is None:
            return self.reset()
        if self.current is None:
            raise Conflict("Reset the probe to begin a fresh contact cycle.")
        return dict(self.session.scene(), run=self.run, state=self.current)

    def reset(self) -> dict:
        from probe import ProbeSession

        if self.session is None:
            self.session = ProbeSession(self.volume)
        self.current = None
        self.current = self.session.reset()
        self.run += 1
        return self.state()

    def step(self, request: dict) -> dict:
        if self.current is None or (request.get("run"), request.get("frame")) != (
            self.run,
            self.current["frame"],
        ):
            raise Conflict("The probe state changed. Reload or reset to continue.")
        try:
            if request.get("automatic") is True:
                if "direction" in request or "axis" in request:
                    raise ValueError("Choose either automatic indentation or a manual command.")
                self.current = self.session.automatic_step(self.current)
            else:
                self.current = self.session.step(
                    request.get("direction"), request.get("axis", "dv")
                )
        except ValueError:
            raise
        except Exception:
            self.current = None
            raise
        return {"run": self.run, "state": self.current}

    def close(self) -> None:
        if self.session is not None:
            self.session.close()


def serve(port: int, atlas_dir: Path, ca1_response: Path, probe_volume: Path) -> None:
    if not all((STUDIO / file).is_file() for file, _ in STATIC.values()):
        raise SystemExit("Studio assets are missing. Run npm ci in the studio directory.")

    lab = Lab()
    probe = ProbeLab(probe_volume)
    organism = OrganismBridge(STUDIO.parent)
    atlas = AtlasPack(atlas_dir, ca1_response) if (atlas_dir / "manifest.json").is_file() else None
    hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}

    class Handler(BaseHTTPRequestHandler):
        def send(
            self, status: HTTPStatus, kind: str, body: bytes, *, encoded: bool = False
        ) -> None:
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            if encoded:
                self.send_header("Content-Encoding", "gzip")
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
                return

        def json(self, status: HTTPStatus, data: dict) -> None:
            body = json.dumps(data, allow_nan=False, separators=(",", ":")).encode()
            self.send(status, "application/json", body)

        def do_GET(self) -> None:
            if self.headers.get("Host") not in hosts:
                self.json(HTTPStatus.FORBIDDEN, {"error": "Studio requires a loopback host."})
            elif self.path in STATIC:
                file, mime = STATIC[self.path]
                self.send(HTTPStatus.OK, mime, (STUDIO / file).read_bytes())
            elif self.path == "/api/state":
                self.call(lab.state)
            elif self.path == "/api/probe":
                self.call(probe.state)
            elif self.path == "/api/organism":
                self.organism_data("state")
            elif self.path == "/api/organism/model":
                self.organism_data("asset")
            elif self.path == "/api/atlas" or self.path.startswith("/api/atlas/"):
                self.atlas_data()
            else:
                self.json(HTTPStatus.NOT_FOUND, {"error": "Unknown route."})

        def atlas_data(self) -> None:
            if atlas is None:
                self.json(
                    HTTPStatus.SERVICE_UNAVAILABLE,
                    {"error": "Build the local Allen atlas pack and restart Studio."},
                )
                return
            try:
                match self.path.split("/")[3:]:
                    case []:
                        self.json(HTTPStatus.OK, atlas.manifest)
                        return
                    case ["surface", identifier]:
                        payload = atlas.surface(int(identifier))
                    case ["response"] if atlas.response is not None:
                        payload = atlas.response
                    case ["section", plane, index]:
                        payload = atlas.section(plane, int(index))
                    case _:
                        raise KeyError("Unknown atlas resource.")
            except (KeyError, FileNotFoundError):
                self.json(HTTPStatus.NOT_FOUND, {"error": "Unknown atlas resource."})
            except ValueError as error:
                self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            else:
                self.send(HTTPStatus.OK, "application/octet-stream", payload, encoded=True)

        def organism_data(self, operation: str, request: dict | None = None) -> None:
            try:
                status, payload, compressed = organism.request(operation, request)
            except FileNotFoundError as error:
                self.json(HTTPStatus.SERVICE_UNAVAILABLE, {"error": str(error)})
            except Exception:
                traceback.print_exc()
                self.json(
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                    {"error": "The Organism runtime stopped. Check the server log and reset."},
                )
            else:
                self.send(status, "application/json", payload, encoded=compressed)

        def do_POST(self) -> None:
            host = self.headers.get("Host")
            if host not in hosts or self.headers.get("Origin") not in (None, f"http://{host}"):
                self.json(HTTPStatus.FORBIDDEN, {"error": "Studio only accepts local actions."})
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 1024 or self.headers.get_content_type() != "application/json":
                    raise ValueError("Expected a JSON object of at most 1024 bytes.")
                self.connection.settimeout(5)
                request = json.loads(self.rfile.read(size))
                if not isinstance(request, dict):
                    raise ValueError("Expected a JSON object.")
            except (TimeoutError, ValueError) as error:
                self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
                return
            if self.path == "/api/step":
                self.call(lab.step, request)
            elif self.path == "/api/reset":
                self.call(lab.reset)
            elif self.path == "/api/probe/step":
                self.call(probe.step, request)
            elif self.path == "/api/probe/reset":
                self.call(probe.reset)
            elif self.path == "/api/organism/step":
                self.organism_data("step", request)
            elif self.path == "/api/organism/reset":
                self.organism_data("reset")
            elif self.path == "/api/organism/pair/reset":
                self.organism_data("pair-reset", request)
            elif self.path == "/api/organism/pair/step":
                self.organism_data("pair-step", request)
            else:
                self.json(HTTPStatus.NOT_FOUND, {"error": "Unknown route."})

        def call(self, operation, *args) -> None:
            try:
                data = worker.submit(operation, *args).result()
            except Conflict as error:
                self.json(HTTPStatus.CONFLICT, {"error": str(error)})
            except FileNotFoundError:
                self.json(
                    HTTPStatus.SERVICE_UNAVAILABLE,
                    {"error": "Build the left CA1 probe scaffold using the development handoff."},
                )
            except ValueError as error:
                self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            except Exception:
                traceback.print_exc()
                self.json(
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                    {"error": "SOFA could not advance. Reset the scene or inspect the server log."},
                )
            else:
                self.json(HTTPStatus.OK, data)

    # SOFA scene operations always execute on one dedicated thread.
    with (
        ThreadPoolExecutor(max_workers=1) as worker,
        ThreadingHTTPServer(("127.0.0.1", port), Handler) as http,
    ):
        print(f"InSilcision Studio is ready at http://127.0.0.1:{port}", flush=True)
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            organism.close()
            worker.submit(probe.close).result()
            worker.submit(lab.close).result()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--atlas", type=Path, default=STUDIO.parent / "artifacts/atlas")
    parser.add_argument(
        "--ca1-response", type=Path, default=STUDIO.parent / "artifacts/m4/ca1-fem/studio.json"
    )
    parser.add_argument(
        "--probe-volume", type=Path, default=STUDIO.parent / "artifacts/m5/ca1-probe-volume.npz"
    )
    options = parser.parse_args()
    serve(options.port, options.atlas, options.ca1_response, options.probe_volume)
