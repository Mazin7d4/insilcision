# InSilcision contributor instructions

InSilcision is a simulation-only virtual biology and surgery laboratory.

- Keep all actuation simulation-only. Never add physical robot control or animal-procedure automation.
- Develop Core, Studio, and Bench as one platform. Core owns anatomy and physics, Studio presents
  authoritative state and sends bounded virtual instrument commands, and Bench records and evaluates
  experiments against the same Core interfaces.
- Ship demonstrable experiments in milestone order. Exercise the real backend and report measurable
  outcomes. Verify Studio interactions in a browser and capture genuine screenshots or recordings
  when a change affects the experience.
- Distinguish software verification, simulation verification, experimental validation, and biological predictive validation.
- Never infer tissue mechanics or physiology from anatomy alone.
- Do not expose a CLI command until its implementation is real; unavailable capabilities must fail clearly.
- Pin simulator, data, and model revisions. Preserve units, coordinate conventions, hashes, seeds, and provenance.
- Keep backend-specific runtimes isolated when their Python or binary requirements conflict.
- Use the pinned native Windows simulator on the Omen. Record an observed incompatibility before
  introducing a WSL fallback or changing the simulator pin.
- Add fast deterministic tests, but do not use mocks as proof of a real simulation.
- Update the root README progress tracker after meaningful changes. Do not remove unfinished scope.
- Keep generated artifacts, downloaded datasets, secrets, and large third-party files out of Git.
- Review file-level licenses before copying or redistributing third-party code or assets.

