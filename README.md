# InSilcision

**Autonomous surgery, simulated.**

InSilcision is an open-research project for physically grounded virtual surgery and autonomous
surgical-agent benchmarking. It is intended to become a scientific instrument: anatomy, mechanics,
control, measurements, uncertainty, provenance, and validation must remain distinguishable and auditable.
All instrument control is restricted to simulation.

> Current state: the lightweight CLI and upstream audit are software-verified. No surgical simulation has
> yet been executed in this repository. Nothing here is clinically validated or suitable for patient care,
> animal procedures, physical-robot actuation, diagnosis, or treatment.

## 1. Project mission and research objectives

The long-term objective is a reproducible platform in which researchers can import permitted biological
anatomy, construct mechanically simulated specimens, operate virtual instruments, run autonomous agents,
measure outcomes and failures, replay experiments, and compare methods under controlled uncertainty.
InSilcision separates three products: **Core** (simulation and physics integrations), **Bench** (agent
evaluation), and **Studio** (interactive research visualization). Scientific truth takes priority over visual
realism: a realistic rendering is not evidence of correct mechanics, physiology, or clinical utility.

## 2. Intended users and use cases

Primary users are surgical-robotics and embodied-AI researchers, computational biomechanics researchers,
neuroscientists and computational biologists, medical robotics R&D teams, and graduate researchers.
Intended uses include reproducible simulator experiments, controller evaluation, anatomy/mesh pipelines,
sensitivity studies, trajectory and force analysis, and benchmark dataset production. Physical robotic
control and real-world procedural automation are explicitly out of scope.

## 3. Full system scope

- **System A — Anatomical data infrastructure.** Fetch/import permitted datasets; verify integrity and
  provenance; preserve orientation, coordinates, units, labels, and source-to-mesh correspondence; produce
  and validate surfaces and tetrahedral meshes. Mouse-brain anatomy is first, followed by rat, fly, and
  other supported datasets.
- **System B — Biomechanical simulation.** Deformable volumetric tissue, calibrated constitutive models,
  collision/contact, forces, stable integration, constraints, topology-aware separation, removal,
  diagnostics, uncertainty, and later heterogeneous, viscoelastic, puncture, and fluid models.
- **System C — Virtual surgical instruments.** Measurable probes, needles, graspers/forceps, cutting tools,
  retractors, and cameras with geometry, kinematics, contact, tool actions, force limits, trajectories,
  deterministic resets, and state/image observations.
- **System D — Virtual procedures.** Machine-readable, replayable tasks for target navigation, controlled
  contact/deformation, incision, separation/dissection, needle placement, manipulation, and multi-step
  interventions, each with purpose, spaces, constraints, completion/failure criteria, metrics, and baselines.
- **System E — Autonomous AI agents.** Model-agnostic high-level planners, structured bounded actions,
  deterministic simulation execution, observations, constrained controllers, and evaluators for scripted,
  classical, RL, VLA, local/open-weight, Anthropic, and OpenAI policies. Physics remains authoritative.
- **System F — Benchmarking.** Repeated-seed evaluation of completion, targeting error, trajectories,
  unintended contact, simulated loss/damage, force violations, recovery, time, inference cost, reliability,
  observation noise, anatomy variation, and tissue-property sensitivity, with non-LLM baselines and held-out
  evaluation cases. Simulation fidelity is scored separately from agent performance.
- **System G — Scientific experiments.** Versioned configs and IDs, seeds, provenance, mesh hashes, backend
  and model versions, material parameters, traces, diagnostics, artifacts, statistics, comparisons, failure
  analysis, and exportable figures/tables.
- **System H — Visualization.** Eventually, a restrained desktop/browser environment for anatomy,
  instruments, live mechanics, cuts, cameras, overlays, playback, controls, benchmarks, and side-by-side
  comparisons. Every supported workflow remains CLI-operable.
- **System I — Research integrations.** Tracked extensions for additional backends and anatomy, custom
  instruments, RL training, validated neural dynamics, calibrated tissue, user experiments, batch jobs,
  hardware-independent evaluation, and research dataset publication.
- **System J — Distribution and future commercialization.** Python research releases, reproducible public
  artifacts, and later optional managed compute, privacy, collaboration, enterprise integration, and
  commercial-license analysis. Cloud, authentication, payments, and SaaS wait for scientific-core value.

## 4. Current verified capabilities

Verified at validation **Level 1 (software verification)** on 2026-11-08:

- Installable `src`-layout Python package with an `insilcision` entry point.
- `--help`, `doctor`, `status`, and `upstream audit` commands with JSON output where useful.
- Non-mutating detection of core tools, Python modules, SOFA bindings, SOFA_ENV, WSL, GPU, and disk space.
- Pinned upstream audit records and an evidence-based primary-backend ADR.
- Automated unit/documentation checks, Ruff configuration, dependency lock, and Linux CI definition.
- Private GitHub handoff with a history-wide hygiene audit and machine-independent Omen resume guide.

Not verified: SOFA loading, a simulation scene, physics stepping, virtual instrument motion, contact,
cutting, measurements, anatomy ingestion, experiment persistence, replay, any benchmark, or any biological
claim. Commands for those capabilities are intentionally not exposed yet.

## 5. Scientific limitations and validation status

InSilcision uses four evidence levels:

1. **Software verification:** code and interfaces run; deterministic properties and artifacts are checked.
2. **Simulation verification:** stable mesh states, solver behavior, interactions, and outputs are checked.
3. **Experimental validation:** mechanics or cutting agree with independent measurements and uncertainty.
4. **Biological predictive validation:** predicted consequences agree with independent biological studies.

The project currently achieves only Level 1 for its CLI. SOFA_ENV precision cutting uses `SofaCarving` and
tracks removed surface triangles; it must not be represented as a calibrated tissue-fracture model. Official
SOFA documentation describes tetrahedral volume tearing as work in progress (TRL 3). The Allen CCFv3 is a
population reference atlas, not an individual animal and not a mechanics dataset. Unknown properties remain
unknown; geometry alone cannot establish recovery, treatment effects, physiology, or biological fidelity.

## 6. Current architecture and dependencies

The core is Python 3.11+ with Typer and Pydantic, managed by `uv`. It does not import simulator binaries at
module load. SOFA + SofaPython3 is the selected primary backend, and pinned SOFA_ENV is the first integration
target. Its current installer expects Python 3.10 and downloads SOFA v24.06, while current official SOFA
release documentation is v26.06; this compatibility gap requires an isolated simulator environment and a
tested pin. NVIDIA Medical Physics Simulation remains a future alternative, not a simultaneous dependency.
See [ADR 0001](docs/adr/0001-simulation-foundation.md) and [THIRD_PARTY.md](THIRD_PARTY.md).

## 7. Installation and supported environments

The verified core CLI supports Windows and Linux with Python 3.11+ and `uv`:

```bash
uv sync --dev
uv run insilcision --help
uv run insilcision doctor --core-only
```

Linux is the preferred simulator host. The inspected Windows machine has Python 3.14/3.11 and `uv`, but no
WSL, SOFA, SofaPython3, or SOFA_ENV, and approximately 8.0 GiB free after creating the core environment. A simulator installation recipe will be
published only after its exact SOFA/SofaPython3/SOFA_ENV combination executes successfully. Do not install
SOFA_ENV into the core environment: its compiled ABI and dependency footprint belong in a separate runtime.

## 8. CLI command reference

Only implemented commands are visible:

```text
insilcision --help
insilcision --version
insilcision doctor [--core-only] [--json]
insilcision status [--json]
insilcision upstream audit [--json]
```

`doctor` exits 0 when the requested runtime is ready, 1 when core requirements fail, and 2 when the core is
ready but the SOFA simulation stack is absent. Future data, mesh, scene, agent, benchmark, experiment, and
view commands will be introduced only with working implementations and actionable failure modes.

## 9. Real experiment examples and reproduction instructions

There is no real experiment yet, so no result or reproduction claim is presented. The next experiment must
load the pinned SOFA runtime, initialize SOFA_ENV precision cutting headlessly, command its virtual scissors,
advance physics, extract real state and cutting metrics, and persist config/version/trace/result artifacts.
An analytical or mocked environment will not satisfy this criterion.

## 10. Benchmark methodology and status

No benchmark has run. Planned reports require multiple seeds and distributions, held-out cases, meaningful
non-LLM baselines, externally computed metrics, complete action traces, and explicit cost/failure reporting.
Agent performance and simulator fidelity will be reported independently; an evaluated model cannot be the
sole judge of its own output.

## 11. Project milestone tracker

Weights sum to 100%. A milestone's contribution is `weight × completion`; overall completion is currently
**10.0%** because M0 is verified at 100% with weight 10 and every other milestone is 0%. Dates are evidence dates,
not forecasts.

| Milestone (weight) | Status / completion | Measurable acceptance criteria | Current evidence | Dependencies / blockers | Last verified |
|---|---:|---|---|---|---|
| M0 — Repository, licensing audit, CLI, reproducible environment (10%) | VERIFIED / 100% | Installable locked core; CLI help/doctor/status/audit; CI/tests; licensing audit and explicit temporary notice; reproducible handoff | Core source, tests, lock/CI, ADR, upstream pins, private GitHub repository, `docs/DEVELOPMENT_HANDOFF.md` | Final public license remains a later distribution decision; simulator execution belongs to M1 | 2026-11-08 |
| M1 — Working upstream surgical simulation (12%) | NOT STARTED / 0% | Another developer executes pinned upstream task; instrument moves; physics steps; interaction and real state/metrics are captured | None | HP Omen WSL2/GPU environment not yet verified; SOFA/Python compatibility gate remains | 2026-11-08 |
| M2 — Native InSilcision simulation integration (8%) | NOT STARTED / 0% | Narrow reset/observe/act/step/terminate/measure/replay adapter and scripted baseline | None | M1 | 2026-11-07 |
| M3 — Biological data ingestion and validation (8%) | NOT STARTED / 0% | Official Allen files fetched externally; checksums, terms, orientation, spacing, units, labels, transforms verified | None | Data terms and storage | 2026-11-07 |
| M4 — Anatomical mesh and simulation integration (9%) | NOT STARTED / 0% | Reproducible labeled ROI mesh passes scale/orientation/quality checks and executes in the simulator | None | M2, M3 | 2026-11-07 |
| M5 — Deformable mechanics and tool contact (9%) | NOT STARTED / 0% | Documented constitutive model, stable solver/contact, forces/displacements and sensitivity diagnostics | None | M4; material data | 2026-11-07 |
| M6 — Physically meaningful cutting and calibration (10%) | NOT STARTED / 0% | Topology/separation method plus force/outcome comparison to independent measurements with uncertainty | None | SOFA volume tearing is WIP; carving deletion is insufficient; data needed | 2026-11-07 |
| M7 — Autonomous instrument-control environment (7%) | NOT STARTED / 0% | Bounded Gymnasium-compatible control, deterministic seeds/resets, termination, observations, baseline | None | M2, M5 | 2026-11-07 |
| M8 — LLM and robotics-policy adapters (6%) | NOT STARTED / 0% | Auditable schemas and budgets for at least one model and one lower-level policy, physics authoritative | None | M7 | 2026-11-07 |
| M9 — Reproducible benchmark suite (7%) | NOT STARTED / 0% | Held-out cases, repeated seeds, distributions, non-LLM baselines, fidelity separated from performance | None | M6–M8 | 2026-11-07 |
| M10 — Experiment visualization and replay (5%) | NOT STARTED / 0% | CLI replay plus verified trajectory/force/tissue-state visualization from persisted artifacts | None | M2, M9 | 2026-11-07 |
| M11 — External validation and research release (5%) | NOT STARTED / 0% | Independent reproduction, documented calibration evidence, complete notices/provenance, research release | None | M6, M9, license decision | 2026-11-07 |
| M12 — Publication-ready research and public distribution (4%) | NOT STARTED / 0% | Reproducible paper artifacts, public package/docs/data statements, governance and release process | None | M11 | 2026-11-07 |

## 12. Overall completion percentage

**10.0% as of 2026-11-08.** This measures completion of the full A–J scope through weighted milestone
acceptance criteria. It is not a measure of biological validity. No simulation milestone is complete.

## 13. Known blockers and technical debt

- No installed SOFA runtime, WSL distribution, or detected simulator-compatible Python environment.
- Current SOFA_ENV source pins a SOFA v24.06 download and Python 3.10, while current SOFA documentation is
  v26.06/Python 3.12; a verified compatibility matrix is required before locking the simulator runtime.
- The original ThinkPad had insufficient storage and no simulator runtime; M1 is intentionally assigned to the HP Omen handoff environment.
- `SofaCarving` removes topology elements; this is not calibrated force-dependent cutting.
- Official SOFA volume tearing is work in progress; no mature volumetric-cutting route is selected.
- Final InSilcision public license awaits ownership and plugin/dependency compatibility decisions.
- Allen data terms, exact release, checksums, coordinate mapping, and redistribution constraints are open.
- CI currently verifies only the lightweight core; simulator CI must use a real runtime, never a mock.

## 14. Research roadmap and future extensions

Priority order is verified simulator execution; anatomy; credible mechanics/cutting; instrument control;
scripted and classical baselines; autonomous adapters; benchmarks and validation; replay/visualization;
publication; and only then optional cloud/commercial services. Neural dynamics (for example, a future
carefully scoped The Virtual Brain integration), fluids, physiology, and intervention studies require their
own mechanistic validation and cannot be inferred from geometric tissue removal.

## 15. License, data provenance, and attribution

The original source is temporarily all-rights-reserved while the required compatibility/ownership audit is
completed; this is not yet an open-source grant. See [LICENSE](LICENSE) and [THIRD_PARTY.md](THIRD_PARTY.md).
Third-party datasets and simulator binaries are externally acquired, versioned, hashed, and kept out of Git.
Each experiment will record source URLs, release identifiers, checksums, coordinate/units metadata, mesh
hashes, simulator revisions, parameters, seeds, and required citations/notices.

## 16. Latest verified development status

Across 2026-11-07 and 2026-11-08, the Windows host and empty workspace were inspected; upstream revisions and release tags were queried;
SOFA_ENV source at the pinned commit was reviewed; and the lightweight repository, CLI, diagnostic model,
audit manifest, tests, CI, licensing records, and architecture decision were created. The selected foundation
is SOFA + SofaPython3 with SOFA_ENV as the immediate isolated task target. M0 was completed with a private
GitHub handoff and a documented WSL2/Omen resume environment. The next highest-value work, reserved for the
HP Omen, is a real headless execution of the pinned precision-cutting scene with a persisted state/action/metric trace.

