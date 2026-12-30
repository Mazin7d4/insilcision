"""Track sampled stance and per-leg touchdown intervals in simulation time."""

from collections import deque
from statistics import median

LEGS = ("LF", "LM", "LH", "RF", "RM", "RH")
MIN_INTERVAL_S = 0.025


class Gait:
    def __init__(self, stance):
        self.stance = tuple(stance)
        self.last = [None] * len(LEGS)
        self.intervals = [deque(maxlen=8) for _ in LEGS]

    def observe(self, time_s, stance):
        for index, (prior, current) in enumerate(zip(self.stance, stance, strict=True)):
            if prior or not current:
                continue
            earlier = self.last[index]
            if earlier is None:
                self.last[index] = time_s
            elif time_s - earlier >= MIN_INTERVAL_S:
                self.intervals[index].append(time_s - earlier)
                self.last[index] = time_s
        self.stance = tuple(stance)

    def periods_ms(self):
        return [round(median(pairs) * 1000, 1) if pairs else None for pairs in self.intervals]
