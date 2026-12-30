"""Verify bounded CA1 indentation and replay exports against the native simulator."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from probe import ProbeSession

SITES = {"center": (0, 0), "anterior-left": (-4, -4), "posterior-right": (4, 4)}


def observation(state: dict) -> dict:
    record = {key: value for key, value in state.items() if key != "vertices_mm"}
    vertices = np.asarray(state["vertices_mm"], dtype="<f8")
    return dict(record, surface_sha256=hashlib.sha256(vertices.tobytes()).hexdigest())


def protocol(session: ProbeSession, offsets: tuple[int, int]) -> list[dict]:
    traces = [observation(session.reset())]
    for axis, count in zip(("ap", "lr"), offsets, strict=True):
        for _ in range(abs(count)):
            traces.append(observation(session.step(1 if count > 0 else -1, axis)))
    for _ in range(220):
        state = session.automatic_step(traces[-1])
        traces.append(observation(state))
        if state["indentation"]["phase"] == "complete":
            return traces
    raise RuntimeError("Indentation exceeded its step budget.")


def replay(session: ProbeSession, frames: list[dict]) -> list[dict]:
    if not 1 < len(frames) <= 1001 or frames[0]["frame"] != 0:
        raise ValueError("Replay requires a capture beginning at reset with up to 1,000 steps.")
    state = session.reset()
    replayed = []
    for index, expected in enumerate(frames):
        if expected["frame"] != index:
            raise ValueError("A replay requires consecutive frames starting at zero.")
        if index:
            if "indentation" in expected:
                state = session.automatic_step(state)
            else:
                command = expected["command"]
                state = (
                    session.step(command["direction"], command["axis"])
                    if isinstance(command, dict)
                    else session.step(command)
                )
        actual = observation(state)
        comparable = actual.copy()
        if "surface_sha256" not in expected:
            comparable.pop("surface_sha256")
        if comparable != expected:
            raise RuntimeError(f"Native replay differs at recorded frame {expected['frame']}.")
        replayed.append(actual)
    return replayed


def experiment(source: Path, output: Path, trace: Path | None, sites: list[str]) -> None:
    session = ProbeSession(source)
    report = {"config": session.config}
    output.mkdir(parents=True, exist_ok=True)
    try:
        if trace is not None:
            capture = json.loads(trace.read_text(encoding="utf-8"))
            if capture["config"] != session.config:
                raise ValueError("The export uses a different model or experiment configuration.")
            verified = replay(session, capture["frames"])
            write_trace(output / "replayed.jsonl", verified)
            report.update(verified_frames=len(verified), terminal=verified[-1])
        else:
            report["sites"] = {}
            for name in sites:
                frames = protocol(session, SITES[name])
                if protocol(session, SITES[name]) != frames:
                    raise RuntimeError(f"The {name} indentation did not repeat exactly.")
                write_trace(output / f"{name}.jsonl", frames)
                report["sites"][name] = {
                    "identical_runs": 2,
                    "verified_frames": len(frames),
                    "terminal": frames[-1],
                }
    finally:
        session.close()
    (output / "result.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


def write_trace(path: Path, frames: list[dict]) -> None:
    path.write_text(
        "".join(json.dumps(frame, allow_nan=False) + "\n" for frame in frames), encoding="utf-8"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("volume", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--trace", type=Path)
    parser.add_argument("--site", action="append", choices=SITES)
    args = parser.parse_args()
    experiment(args.volume, args.output, args.trace, args.site or list(SITES))
