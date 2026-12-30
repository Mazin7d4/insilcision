"""Reversible attenuation of one leg's seven MuJoCo position servos."""

import hashlib
import json
from pathlib import Path
from time import perf_counter

import mujoco as mj
import numpy as np
from comparison import GAINS, ONSET, PHASES, TRIAL_FRAMES, interval_gain, outcomes
from gait import LEGS
from locomotion import FRAME_S, FlyExperiment

BATCH = 8


class ServoGain:
    def __init__(self, model, leg):
        self.model = model
        self.indices = []
        for i in range(model.nu):
            if model.actuator_trntype[i] != mj.mjtTrn.mjTRN_JOINT:
                continue
            body = model.jnt_bodyid[model.actuator_trnid[i, 0]]
            segment = model.body(body).name.rsplit("/", 1)[-1]
            if segment.startswith(leg.lower() + "_"):
                self.indices.append(i)
        gain = model.actuator_gainprm[self.indices, 0]
        bias = model.actuator_biasprm[self.indices, 1]
        if (
            len(self.indices) != 7
            or not (model.actuator_gaintype[self.indices] == mj.mjtGain.mjGAIN_FIXED).all()
            or not (model.actuator_biastype[self.indices] == mj.mjtBias.mjBIAS_AFFINE).all()
            or not np.array_equal(gain, -bias)
            or not (gain > 0).all()
        ):
            raise RuntimeError(
                "The compiled model lacks seven matching position servos on this leg."
            )
        self.names = [model.actuator(i).name for i in self.indices]
        self.gain = gain.copy()
        self.bias = bias.copy()

    def apply(self, percent):
        self.model.actuator_gainprm[self.indices, 0] = self.gain * (percent / 100)
        self.model.actuator_biasprm[self.indices, 1] = self.bias * (percent / 100)


class MatchedTrial:
    def __init__(self, asset=None):
        self.baseline = FlyExperiment(asset)
        self.modified = FlyExperiment(self.baseline.asset)
        if self.baseline.config != self.modified.config:
            raise RuntimeError("The matched trials must start with identical compiled models.")
        self.servos = None
        self.profile = []
        self.cached_baseline = None

    def reset(self, leg, percent, *, reuse_baseline=False):
        if leg not in LEGS or type(percent) is not int or percent not in GAINS:
            raise ValueError("Choose an anatomical leg and a supported gain percentage.")
        if self.servos is not None:
            self.servos.apply(100)
        self.servos = ServoGain(self.modified.model, leg)
        self.leg = leg
        self.percent = percent
        self.active = 100
        self.reused = reuse_baseline and self.cached_baseline is not None
        self.profile.clear()
        self.config = {
            "model": self.baseline.config,
            "protocol": "single-leg proportional position gain, symmetric walking drive",
            "leg": leg,
            "gain_percent": percent,
            "servo_names": self.servos.names,
            "phase_frames": PHASES,
            "sample_s": FRAME_S,
            "frame_limit": TRIAL_FRAMES,
        }
        self.frames = []
        initial = self.cached_baseline[0] if self.reused else self.baseline.reset()
        return self.record(initial, self.modified.reset())

    def record(self, baseline, modified):
        frame = baseline["frame"]
        if modified["frame"] != frame or (frame <= ONSET and baseline != modified):
            raise RuntimeError("Matched trial timelines or pre-intervention observations differ.")
        paired = {
            "frame": frame,
            "gain_percent": self.active,
            "baseline": baseline,
            "modified": modified,
        }
        self.frames.append(paired)
        return paired

    def batch(self):
        frames = []
        start = perf_counter()
        for _ in range(min(BATCH, TRIAL_FRAMES - self.modified.frame)):
            gain = interval_gain(self.modified.frame, self.percent)
            if gain != self.active:
                self.servos.apply(gain)
                self.active = gain
            if self.reused:
                baseline = self.cached_baseline[self.modified.frame + 1]
            else:
                baseline = self.baseline.advance("walk")
            frames.append(self.record(baseline, self.modified.advance("walk")))
        self.profile.append(perf_counter() - start)
        return frames

    def report(self):
        if self.modified.frame != TRIAL_FRAMES or self.active != 100:
            raise RuntimeError("The trial must finish with the original position-servo gains.")
        model = self.modified.model
        indices = self.servos.indices
        if not np.array_equal(
            model.actuator_gainprm[indices, 0], self.servos.gain
        ) or not np.array_equal(model.actuator_biasprm[indices, 1], self.servos.bias):
            raise RuntimeError("The selected servo gains did not return to their original values.")
        self.cached_baseline = tuple(frame["baseline"] for frame in self.frames)
        return outcomes(self.frames, LEGS.index(self.leg))


def contents(model, frames):
    return json.dumps({"config": model, "frames": frames}, allow_nan=False, separators=(",", ":"))


def bench_pair(output: Path, leg: str, percent: int, replay: Path | None):
    trial = MatchedTrial()

    def run():
        trial.reset(leg, percent)
        while trial.modified.frame < TRIAL_FRAMES:
            trial.batch()
        return contents(trial.config, trial.frames)

    if replay is not None:
        capture = json.loads(replay.read_text(encoding="utf-8"))
        leg = capture["config"]["leg"]
        percent = capture["config"]["gain_percent"]
        data = run()
        if json.loads(data) != capture:
            raise RuntimeError("The browser pair differs from the independent native trial.")
        verified = {"replayed_frames_per_trial": len(trial.frames)}
    else:
        data = run()
        if data != run():
            raise RuntimeError("The matched trials failed exact repeatability.")
        if percent < 100 and not any(
            row["baseline"]["dynamics_sha256"] != row["modified"]["dynamics_sha256"]
            for row in trial.frames[ONSET + 1 :]
        ):
            raise RuntimeError("Attenuation produced no measured change in the model.")
        if percent == 100 and any(row["baseline"] != row["modified"] for row in trial.frames):
            raise RuntimeError("The equal-gain control diverged.")
        verified = {"identical_runs": 2}

    output.mkdir(parents=True, exist_ok=False)
    (output / "pair.json").write_text(data, encoding="utf-8")
    result = {
        **verified,
        "frames_per_trial": len(trial.frames),
        "sha256": hashlib.sha256(data.encode()).hexdigest(),
        "configuration": trial.config,
        "outcomes": trial.report(),
        "wall_seconds_last_pair": sum(trial.profile),
        "peak_batch_wall_ms": max(trial.profile) * 1000,
    }
    (output / "result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))
