import runpy
from pathlib import Path

import pytest

MODULE = runpy.run_path(str(Path(__file__).resolve().parents[1] / "organism/comparison.py"))


def test_gain_window_has_exact_sample_boundaries():
    gain = MODULE["interval_gain"]
    assert [gain(i, 25) for i in (0, 39, 40, 119, 120, 159)] == [100, 100, 25, 25, 100, 100]


def test_outcomes_difference_uses_matching_intervals_and_stance_samples():
    frames = []
    for frame in range(161):
        active_steps = max(0, min(frame, 120) - 40)
        baseline = {
            "time_s": frame / 100,
            "distance_mm": frame / 10,
            "heading_deg": 0.0,
            "stance": [True, False],
        }
        modified = {
            **baseline,
            "distance_mm": baseline["distance_mm"] - active_steps / 50,
            "heading_deg": active_steps / 10,
            "stance": [not 40 < frame <= 120, False],
        }
        frames.append({"baseline": baseline, "modified": modified})
    result = MODULE["outcomes"](frames, 0)
    assert result["before"]["difference"]["speed_mm_s"] == 0
    assert result["reduced"]["difference"]["speed_mm_s"] == pytest.approx(-2)
    assert result["reduced"]["difference"]["heading_change_deg"] == 8
    assert result["reduced"]["difference"]["stance_fraction"] == -1
    assert result["restored"]["difference"]["heading_change_deg"] == 0
