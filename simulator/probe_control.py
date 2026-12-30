"""Bounded, observation-driven indentation protocol for the virtual probe."""

INDENT_MM = 0.10
FORCE_LIMIT_UN = 15.0
HOLD_S = 0.16
RECOVERY_S = 0.40
TRANSFER_GAP_UM = 75.0
LATERAL_LIMIT_MM = 0.225


class Indentation:
    def __init__(self, dt: float, max_travel_mm: float, step_mm: float) -> None:
        self.hold_steps = round(HOLD_S / dt)
        self.recovery_steps = round(RECOVERY_S / dt)
        self.max_travel_mm = max_travel_mm
        self.step_mm = step_mm
        self.phase = "seek"
        self.first_contact_mm = None
        self.target_mm = None
        self.held = None
        self.reason = None
        self.remaining = 0

    def advance(self, prior, step):
        """Observe, command one native step, and record any phase transition."""
        if self.phase == "complete":
            raise ValueError(
                "This indentation is complete. Move the probe or reset the experiment."
            )
        before = prior["measurements"]
        if self.phase in ("seek", "load", "hold") and before["reaction_un"] > FORCE_LIMIT_UN:
            self.reason = "force limit exceeded"
            self.phase = "return"

        direction = {"seek": 1, "load": 1, "hold": 0, "return": -1, "recover": 0}[self.phase]
        state = step(direction)
        observed = state["measurements"]
        travel = observed["travel_mm"]
        if self.phase in ("seek", "load", "hold") and observed["reaction_un"] > FORCE_LIMIT_UN:
            self.reason = "force limit exceeded"
            self.phase = "return"
        elif self.phase == "seek":
            if observed["active_constraints"]:
                self.first_contact_mm = travel
                self.target_mm = travel + round(INDENT_MM / self.step_mm) * self.step_mm
                if self.target_mm > self.max_travel_mm + 1e-9:
                    self.reason = "insufficient travel after contact"
                    self.phase = "return"
                else:
                    self.phase = "load"
            elif travel >= self.max_travel_mm - 1e-9:
                self.reason = "contact not reached"
                self.phase = "return"
        elif self.phase == "load" and travel >= self.target_mm - 1e-9:
            self.phase = "hold"
            self.remaining = self.hold_steps
        elif self.phase == "hold":
            self.remaining -= 1
            if self.remaining == 0:
                self.held = observed.copy()
                if not observed["active_constraints"]:
                    self.reason = "no sustained contact at the end of the hold"
                self.phase = "return"
        elif self.phase == "return" and travel <= 1e-9:
            self.phase = "recover"
            self.remaining = self.recovery_steps
        elif self.phase == "recover":
            self.remaining -= 1
            if self.remaining == 0:
                if observed["active_constraints"] and self.reason is None:
                    self.reason = "contact did not clear after retraction"
                self.phase = "complete"

        state["indentation"] = {
            "phase": self.phase,
            "first_contact_mm": self.first_contact_mm,
            "target_mm": self.target_mm,
            "held": self.held,
            "reason": self.reason,
        }
        return state
