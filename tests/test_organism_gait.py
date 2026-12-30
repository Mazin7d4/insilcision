import runpy
from pathlib import Path


def test_stride_period_uses_successive_touchdowns_and_filters_short_recontacts():
    module = runpy.run_path(str(Path(__file__).resolve().parents[1] / "organism/gait.py"))
    stance = [True] * 6
    tracker = module["Gait"](stance)
    assert tracker.periods_ms() == [None] * 6

    for time_s, left_front in [
        (0.01, False),
        (0.020, True),
        (0.023, False),
        (0.025, True),
        (0.047, False),
        (0.060, True),
        (0.070, False),
        (0.110, True),
    ]:
        stance[0] = left_front
        tracker.observe(time_s, stance)

    assert tracker.periods_ms() == [45.0, None, None, None, None, None]
