"""Execute and independently rerun the seeded SOFA_ENV synthetic-sheet baseline."""

import argparse
import hashlib
import importlib.metadata
import json
import os
import platform
import time
from pathlib import Path

import numpy as np
from precision import BASELINE, CONFIG, PrecisionSession, action_vector
from sofa_env.base import RenderMode, SofaEnv
from sofa_env.scenes.controllable_object_example import controllable_env


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_json(path: Path, contents: object) -> None:
    path.write_text(json.dumps(contents, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def smoke() -> None:
    scene = Path(controllable_env.__file__).with_name("scene_description.py")
    env = controllable_env.ControllableEnv(scene, render_mode=RenderMode.NONE)
    env.suppress_sofa_init_messages = False
    try:
        env.reset(seed=CONFIG["seed"])
        sphere = env.scene_creation_result["controllable_sphere"]
        start = sphere.get_physical_pose()[:3].copy()
        for _ in range(10):
            # The pinned example's Gymnasium reward wrapper references an undefined variable.
            SofaEnv.step(env, np.array([-1, 0, 0], dtype=np.float32))
        end = sphere.get_physical_pose()[:3]
        if not np.allclose(end - start, [-5, 0, 0]):
            raise RuntimeError("The upstream smoke-test sphere did not move as expected.")
        print(f"Observed sphere motion from {start.tolist()} to {end.tolist()}.")
    finally:
        env.close()


def run(trace_path: Path, actions, expected: list[dict] | None = None) -> dict:
    session = PrecisionSession()
    started = time.perf_counter()
    try:
        initial = session.reset()
        if expected is not None and initial != expected[0]:
            raise RuntimeError("Exported reset state differs from the rebuilt SOFA scene.")
        previous = initial
        unstable_steps = 0
        first_removal = None
        with trace_path.open("x", encoding="utf-8", newline="\n") as trace:
            trace.write(json.dumps(initial, separators=(",", ":"), allow_nan=False) + "\n")
            for index, action in enumerate(actions, 1):
                current = session.step(action)
                if current["time_s"] <= previous["time_s"]:
                    raise RuntimeError("SOFA simulation time did not advance.")
                if current["measurements"]["triangles"] > previous["measurements"]["triangles"]:
                    raise RuntimeError("Primary surface triangle count increased during carving.")
                if expected is not None and current != expected[index]:
                    raise RuntimeError(f"Exported frame {index} differs from the SOFA rerun.")
                if first_removal is None and current["measurements"]["removed_triangles"] > 0:
                    first_removal = current["frame"]
                unstable_steps += current["unstable_deformation"]
                trace.write(json.dumps(current, separators=(",", ":"), allow_nan=False) + "\n")
                previous = current

        final = previous
        displacement = np.linalg.norm(
            np.asarray(final["tool_pose"][:3]) - np.asarray(initial["tool_pose"][:3])
        )
        if expected is None and (displacement < 1.0 or first_removal is None):
            raise RuntimeError("Baseline did not demonstrate both tool motion and surface removal.")
        return {
            "action_count": final["frame"],
            "physics_steps_after_reset": final["frame"] * CONFIG["steps_per_action"],
            "simulated_time_s": final["time_s"],
            "measured_tool_displacement_mm": float(displacement),
            "first_removal_frame": first_removal,
            "upstream_unstable_action_count": unstable_steps,
            "initial": initial["measurements"],
            "final": final["measurements"],
            "upstream_task_terminated": final["finished"],
            "trace_sha256": sha256(trace_path),
            "duration_s_including_reset": time.perf_counter() - started,
        }
    finally:
        session.close()


def experiment(output: Path) -> None:
    output.mkdir(parents=True)
    upstream = Path(controllable_env.__file__).parents[2]
    scene = upstream / "scenes/precision_cutting"
    paths = [
        scene / "scene_description.py",
        scene / "precision_cutting_env.py",
        scene / "meshes/canvas_texture_with_red.png",
        upstream / "sofa_templates/loader.py",
    ]
    paths.extend(
        upstream.parent / "assets/meshes/instruments" / name
        for name in ("instrument_shaft.stl", "scissors_jaw_left.stl", "scissors_jaw_right.stl")
    )
    provenance = {
        "config": CONFIG,
        "actions": BASELINE,
        "platform": platform.platform(),
        "machine": platform.machine(),
        "processor": platform.processor(),
        "logical_cpu_count": os.cpu_count(),
        "python": platform.python_version(),
        "dependencies": {
            item.metadata["Name"]: item.version for item in importlib.metadata.distributions()
        },
        "source_sha256": {
            path.relative_to(upstream.parent).as_posix(): sha256(path) for path in paths
        },
        "carving_binary_sha256": sha256(Path(os.environ["SOFA_ROOT"]) / "bin/SofaCarving.dll"),
    }
    write_json(output / "config.json", provenance)
    actions = [action for count, action in BASELINE for _ in range(count)]
    baseline = run(output / "state.jsonl", actions)
    repeated = run(output / "replay-state.jsonl", actions)
    summary = {
        "baseline": baseline,
        "repeated": repeated,
        "byte_identical_state_trace": baseline["trace_sha256"] == repeated["trace_sha256"],
    }
    write_json(output / "result.json", summary)
    print(json.dumps(summary, indent=2))
    if not summary["byte_identical_state_trace"]:
        raise RuntimeError("Repeated run did not produce a byte-identical trace.")


def replay(source: Path, output: Path) -> None:
    exported = json.loads(source.read_text(encoding="utf-8"))
    if not isinstance(exported, dict) or exported.get("config") != CONFIG:
        raise ValueError("The exported trace does not match the pinned precision-cutting config.")
    frames = exported.get("frames")
    if (
        not isinstance(frames, list)
        or not 1 <= len(frames) <= 241
        or any(
            not isinstance(frame, dict) or frame.get("frame") != index
            for index, frame in enumerate(frames)
        )
    ):
        raise ValueError("Replay needs a contiguous trace starting at a fresh reset.")
    actions = [frame.get("action") for frame in frames[1:]]
    for action in actions:
        action_vector(action)
    output.mkdir(parents=True)
    summary = run(output / "state.jsonl", actions, expected=frames)
    summary["matched_exported_frames"] = len(frames)
    summary["export_sha256"] = sha256(source)
    write_json(output / "result.json", summary)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--smoke", action="store_true")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--replay", type=Path)
    args = parser.parse_args()
    if args.smoke:
        smoke()
    elif args.replay and args.output:
        replay(args.replay, args.output)
    elif args.output:
        experiment(args.output)
    else:
        parser.error("Use --smoke or provide --output for the baseline or --replay.")
