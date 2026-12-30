"""Phase definitions and paired outcomes for the virtual position-servo experiment."""

ONSET = 40
OFFSET = 120
TRIAL_FRAMES = 160
GAINS = (25, 50, 75, 100)
PHASES = (("before", 0, ONSET), ("reduced", ONSET, OFFSET), ("restored", OFFSET, TRIAL_FRAMES))


def interval_gain(frame: int, percent: int) -> int:
    """Gain used on the next integration interval starting at this frame."""
    return percent if ONSET <= frame < OFFSET else 100


def outcomes(frames: list[dict], leg: int) -> dict:
    result = {}
    for name, start, end in PHASES:
        before, after = frames[start], frames[end]
        row = {}
        for trial in ("baseline", "modified"):
            initial, final = before[trial], after[trial]
            time = final["time_s"] - initial["time_s"]
            row[trial] = {
                "speed_mm_s": (final["distance_mm"] - initial["distance_mm"]) / time,
                "heading_change_deg": final["heading_deg"] - initial["heading_deg"],
                "stance_fraction": sum(
                    frame[trial]["stance"][leg] for frame in frames[start + 1 : end + 1]
                )
                / (end - start),
            }
        row["difference"] = {
            key: row["modified"][key] - row["baseline"][key] for key in row["baseline"]
        }
        result[name] = row
    return result
