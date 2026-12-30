"""Run and verify the native locomotion reference, or serve the isolated Studio worker."""

import argparse
import hashlib
import json
import sys
import traceback
from contextlib import redirect_stdout
from pathlib import Path
from uuid import uuid4

from comparison import GAINS, TRIAL_FRAMES
from gait import LEGS
from intervention import MatchedTrial, bench_pair
from locomotion import FRAME_LIMIT, REFERENCE, FlyExperiment


def serialize(value):
    return json.dumps(value, allow_nan=False, separators=(",", ":"))


def reference(lab):
    states = [lab.reset()]
    for command, count in REFERENCE:
        states.extend(lab.advance(command) for _ in range(count))
    return states


def bench(output, capture):
    lab = FlyExperiment()
    if capture is None:
        states = reference(lab)
        if serialize(reference(lab)) != serialize(states):
            raise RuntimeError("The two native locomotion traces differ.")
        split = REFERENCE[0][1]
        heading = [
            states[split]["heading_deg"],
            states[-1]["heading_deg"] - states[split]["heading_deg"],
        ]
        if (
            states[-1]["distance_mm"] <= 1.0
            or heading[0] * heading[1] >= 0
            or any(state is None for state in states[-1]["gait_ms"])
        ):
            raise RuntimeError(
                "The reference did not produce measurable walking and opposite turns."
            )
        evidence = {"identical_runs": 2, "heading_change_by_phase_deg": heading}
    else:
        exported = json.loads(capture.read_text(encoding="utf-8"))
        if exported["config"] != json.loads(serialize(lab.config)):
            raise ValueError("The capture requires the original locomotion configuration.")
        expected = exported["frames"]
        if not 1 < len(expected) <= FRAME_LIMIT + 1 or expected[0]["frame"] != 0:
            raise ValueError("Replay requires a consecutive capture from reset.")
        states = [lab.reset()]
        states.extend(lab.advance(frame["command"]) for frame in expected[1:])
        if json.loads(serialize(states)) != expected:
            raise RuntimeError("The capture differs from the native replay.")
        evidence = {"replayed_frames": len(states)}

    trace = "".join(serialize(state) + "\n" for state in states).encode()
    terminal = states[-1]
    summary = {
        "config": lab.config,
        **evidence,
        "trace_sha256": hashlib.sha256(trace).hexdigest(),
        "frames": len(states),
        "simulation_time_s": terminal["time_s"],
        "path_length_mm": terminal["distance_mm"],
        "net_displacement_mm": terminal["displacement_mm"],
        "mean_planar_speed_mm_s": terminal["distance_mm"] / terminal["time_s"],
        "terminal_stride_period_ms": dict(
            zip(lab.config["legs"], terminal["gait_ms"], strict=True)
        ),
        "sampled_stance_fraction": {
            leg: sum(row["stance"][i] for row in states[1:]) / (len(states) - 1)
            for i, leg in enumerate(lab.config["legs"])
        },
    }
    output.mkdir(parents=True, exist_ok=False)
    (output / "trace.jsonl").write_bytes(trace)
    (output / "result.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


def worker():
    response = sys.stdout
    with redirect_stdout(sys.stderr):
        lab = FlyExperiment()
        current = lab.reset()
        run = uuid4().hex
        pair = None
        pair_run = None
        for line in sys.stdin:
            try:
                request = json.loads(line)
                operation = request["operation"]
                if operation == "asset":
                    reply = dict(lab.asset, model_sha256=lab.config["compiled_model_sha256"])
                elif operation == "state":
                    reply = {"run": run, "config": lab.config, "state": current}
                elif operation == "reset":
                    current = lab.reset()
                    run = uuid4().hex
                    reply = {"run": run, "config": lab.config, "state": current}
                elif operation == "pair-reset":
                    if pair is None:
                        pair = MatchedTrial(lab.asset)
                    frame = pair.reset(
                        request.get("leg"), request.get("gain_percent"), reuse_baseline=True
                    )
                    pair_run = uuid4().hex
                    reply = {
                        "run": pair_run,
                        "config": pair.config,
                        "state": frame,
                        "baseline_reused": pair.reused,
                    }
                elif operation == "pair-step":
                    if pair_run is None or (request.get("run"), request.get("frame")) != (
                        pair_run,
                        pair.modified.frame,
                    ):
                        reply = {
                            "status": 409,
                            "error": "The matched trial changed. Start a new pair.",
                        }
                    elif pair.modified.frame >= TRIAL_FRAMES:
                        reply = {"status": 400, "error": "This pair has completed."}
                    else:
                        frames = pair.batch()
                        reply = {
                            "run": pair_run,
                            "frames": frames,
                            "outcomes": pair.report()
                            if pair.modified.frame == TRIAL_FRAMES
                            else None,
                        }
                elif operation == "step":
                    command = request.get("command")
                    if (request.get("run"), request.get("frame")) != (run, current["frame"]):
                        reply = {
                            "status": 409,
                            "error": "The trial changed. Reload or reset Studio.",
                        }
                    elif not isinstance(command, str):
                        reply = {"status": 400, "error": "Select a locomotion drive."}
                    else:
                        current = lab.advance(command)
                        reply = {"run": run, "state": current}
                else:
                    reply = {"status": 400, "error": "Unknown organism operation."}
            except ValueError as error:
                reply = {"status": 400, "error": str(error)}
            except Exception:
                traceback.print_exc()
                # A partially advanced native state cannot serve further commands.
                break
            response.write(serialize(reply) + "\n")
            response.flush()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--worker", action="store_true")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--replay", type=Path)
    parser.add_argument("--intervention", action="store_true")
    parser.add_argument("--leg", choices=LEGS, default="LF")
    parser.add_argument("--gain", type=int, choices=GAINS, default=25)
    arguments = parser.parse_args()
    if arguments.worker:
        worker()
    elif arguments.output and arguments.intervention:
        bench_pair(arguments.output, arguments.leg, arguments.gain, arguments.replay)
    elif arguments.output:
        bench(arguments.output, arguments.replay)
    else:
        parser.error("Specify --output for the bench or --worker for Studio.")
