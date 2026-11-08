# InSilcision contributor instructions

InSilcision is a scientific instrument, not a clinical system or visual demo.

- Keep all actuation simulation-only. Never add physical robot control or animal-procedure automation.
- Distinguish software verification, simulation verification, experimental validation, and biological predictive validation.
- Never infer tissue mechanics or physiology from anatomy alone.
- Do not expose a CLI command until its implementation is real; unavailable capabilities must fail clearly.
- Pin simulator, data, and model revisions. Preserve units, coordinate conventions, hashes, seeds, and provenance.
- Keep backend-specific runtimes isolated when their Python or binary requirements conflict.
- Add fast deterministic tests, but do not use mocks as proof of a real simulation.
- Update the root README progress tracker after meaningful changes. Do not remove unfinished scope.
- Keep generated artifacts, downloaded datasets, secrets, and large third-party files out of Git.
- Review file-level licenses before copying or redistributing third-party code or assets.

