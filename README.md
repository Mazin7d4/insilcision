# InSilcision

**A virtual laboratory for experimental biology and simulated surgery.**

InSilcision is a research platform for exploring biological specimens, interacting with simulated
tissue, and comparing reproducible experiments. Each experiment records the provenance of its
anatomy, mechanics, controls, measurements, uncertainty, and validation. All instrument control
is restricted to simulation.

> Studio runs locally on Windows. Explore Allen CCF mouse-brain surfaces in Anatomy, operate a
> live virtual sphere against deformable CA1 in Probe, or run and replay the synthetic
> precision-cutting experiment in Mechanics.

## 1. Project mission and research objectives

The long-term objective is a reproducible platform in which researchers can import permitted biological
anatomy, construct mechanically simulated specimens, operate virtual instruments, run autonomous agents,
measure outcomes and failures, replay experiments, and compare methods under controlled uncertainty.
**Core** provides authoritative anatomy, simulation, mechanics, and biological modeling.
**Studio** provides a browser-first 3D lab for exploration, instrument interaction, and playback.
**Bench** records and evaluates reproducible experiments, scripted baselines, and autonomous agents using
the same Core state and actions. Every visual interpretation carries the evidence level of its source.

## 2. Intended users and use cases

Primary users are surgical-robotics and embodied-AI researchers, computational biomechanics researchers,
neuroscientists and computational biologists, medical robotics R&D teams, and graduate researchers.
Studio also serves learners and members of the public interested in how biological structures are
reconstructed and how models behave. Intended uses include reproducible simulator experiments, controller evaluation, anatomy/mesh pipelines,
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
- **System H — Visualization.** A browser-first 3D laboratory develops alongside Core. Each supported
  specimen and experiment gets meaningful interactive views as evidence becomes available. Live mechanics,
  cameras, instruments, overlays, playback, and side-by-side benchmark comparisons build on shared
  state and traces. Scientific workflows remain runnable from the command line.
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

On 2026-12-28, native Windows loaded SOFA and ran the upstream controllable-sphere check and the
precision-cutting experiment. The recorded baseline moved the physical instrument 45.22 mm
and removed 28 of 3,042 surface triangles over 245 physics steps. Two runs produced byte-identical
state traces. Edge exercised real Studio controls, measurements, orbit, export, replay, and reset.
Studio also displays eight reconstructed Allen mouse-brain regions, with isolation, hemisphere
controls, source-label lookup and three orthogonal cutaways. A 9,102-tetrahedron left Field CA1
scaffold ran a bounded elastic test in SOFA. Studio displays the measured frames and keeps the
assumed material parameters visible. Calibrated contact and cutting, benchmark results, and
biological predictions remain open. [M1 evidence](docs/M1_NATIVE_WINDOWS.md)
[Allen annotation evidence](docs/CCF_2017.md) [M4 evidence](docs/M4_ANATOMY_STUDIO.md)

M5 adds live spherical-probe contact on a 2,718-tetrahedron left Field CA1 scaffold. Two headless
runs reproduced each measurement and surface hash. The browser ran the same cycle and exported
matching forces and displacements. A known-load fixture checked reaction-force units, and the
same-geometry refinement study found substantial sensitivity to FEM discretization. The CA1
Indentation lab brings the registered anatomy, three-axis positioning, feedback-driven loading,
and captured-frame review into one Studio experiment. Bench reproduced three virtual sites and
replayed the browser experiment through the same native solver.
[M5 evidence](docs/M5_PROBE_CONTACT.md) [CA1 Indentation Studio](docs/CA1_INDENTATION_STUDIO.md)

The **Organism Lab** runs NeuroMechFly v2 on native Windows MuJoCo. Studio renders the measured
poses of the compiled fly and supports live steering, an upstream two-turn reference, six-leg
contact telemetry and capture review. Bench reproduced the 201-frame trial and verified pose
and gait observations. [Organism Lab evidence and reproduction](docs/ORGANISM_LAB.md)

The **Leg Motor Intervention** workbench uses the same NeuroMechFly model for matched baseline
and gain-reduction trials. Select anatomy directly, compare synchronized 3D poses and trajectory
outcomes, and replay the paired export in Bench. [Intervention evidence and dataset selection](docs/LEG_INTERVENTION.md)

## 5. Scientific limitations and validation status

InSilcision uses four evidence levels:

1. **Software verification:** code and interfaces run; deterministic properties and artifacts are checked.
2. **Simulation verification:** stable mesh states, solver behavior, interactions, and outputs are checked.
3. **Experimental validation:** mechanics or cutting agree with independent measurements and uncertainty.
4. **Biological predictive validation:** predicted consequences agree with independent biological studies.

The CLI and browser interactions have Level 1 evidence. The M1 synthetic sheet, M4 elastic
scaffold, and M5 virtual probe have Level 2 evidence scoped to their measured runs. SOFA_ENV precision
cutting uses `SofaCarving`. Post-action path and off-path subsets matched primary surface
membership at all 50 audited frames. Reward and centerline scores require separate verification.
Official
SOFA documentation describes tetrahedral volume tearing as work in progress (TRL 3). The Allen CCFv3 is a
population reference atlas, not an individual animal and not a mechanics dataset. Unknown properties remain
unknown; geometry alone cannot establish recovery, treatment effects, physiology, or biological fidelity.

## 6. Current architecture and dependencies

The lightweight core is Python 3.11+ with Typer and Pydantic, managed by `uv`. It runs independently
of the simulator binaries. The native Windows simulator uses SOFA + SofaPython3 v24.06 and pinned
SOFA_ENV in an isolated Python 3.10.15 environment. Studio uses Three.js for atlas geometry,
axial label data and simulation state. The optional `atlas` dependency group builds anatomical
geometry. SOFA runs the surgical and deformable mechanics laboratory. A separate pinned native
MuJoCo/FlyGym process runs the articulated organism laboratory. Studio and Bench share the
experiment contract with each backend through its own runtime interface.
[Organism Lab](docs/ORGANISM_LAB.md)
[Backend decision](docs/adr/0001-simulation-foundation.md)
See [ADR 0001](docs/adr/0001-simulation-foundation.md) and [THIRD_PARTY.md](THIRD_PARTY.md).

## 7. Installation and supported environments

The verified core CLI supports Windows and Linux with Python 3.11+ and `uv`:

```bash
uv sync --dev
uv run insilcision --help
uv run insilcision doctor --core-only
```

On native Windows, install the isolated simulator using the [verified reproduction instructions](docs/M1_NATIVE_WINDOWS.md).
Run Studio in a second PowerShell session after installing its locked browser dependencies:

```powershell
npm.cmd --prefix studio ci
pwsh -NoProfile -File simulator/windows.ps1 studio
```

Open [Studio on loopback](http://127.0.0.1:8765). Use a WebGL 2 browser. Studio initializes
each simulator experiment on first use at its reset state. Build the local atlas pack and optional
SOFA response for the [Anatomy lab](http://127.0.0.1:8765/atlas) using the
[M4 reproduction commands](docs/M4_ANATOMY_STUDIO.md#build-and-run-on-the-omen).
Build the local CA1 probe scaffold with the [M5 commands](docs/M5_PROBE_CONTACT.md)
to enable the [Indentation lab](http://127.0.0.1:8765/probe). Prepare the separate
[Organism Lab runtime](docs/ORGANISM_LAB.md#native-windows-setup) to open the
[live fly experiment](http://127.0.0.1:8765/organism) and the
[leg motor intervention](http://127.0.0.1:8765/organism/intervention).

## 8. CLI command reference

Only implemented commands are visible:

```text
insilcision --help
insilcision --version
insilcision doctor [--core-only] [--json]
insilcision status [--json]
insilcision upstream audit [--json]
insilcision anatomy ccf-verify INPUT_DIR --output OUTPUT [--slice INDEX]
```

`doctor` exits 0 when the requested runtime is ready, 1 when core requirements fail, and 2 when the core is
ready but SOFA is unavailable to the active Python interpreter. Use the separate simulator launcher
for SOFA smoke checks and experiments.

## 9. Real experiment examples and reproduction instructions

The [native M1 experiment](docs/M1_NATIVE_WINDOWS.md) runs the pinned scene headlessly and writes its
configuration, action/state traces, and result summary. In Studio, **Run baseline** issues the same actions
to the live simulator. The timeline and **Replay** show captured frames. **Reset** rebuilds the seeded
scene. **Export trace** saves the observations and actions for an independent physics rerun.

## 10. Benchmark methodology and status

No benchmark has run. Planned reports require multiple seeds and distributions, held-out cases, meaningful
non-LLM baselines, externally computed metrics, complete action traces, and explicit cost/failure reporting.
Agent performance and simulator fidelity will be reported independently; an evaluated model cannot be the
sole judge of its own output.

## 11. Project milestone tracker

Weights sum to 100%. A milestone contributes its full weight once its acceptance checks are recorded.
Dates identify observed evidence.

| Milestone (weight) | Status / completion | Measurable acceptance criteria | Current evidence | Dependencies / blockers | Last verified |
|---|---:|---|---|---|---|
| M0 — Repository, licensing audit, CLI, reproducible environment (10%) | VERIFIED / 100% | Installable locked core; CLI help/doctor/status/audit; CI/tests; licensing audit and explicit temporary notice; reproducible handoff | Core source, tests, lock/CI, ADR, upstream pins, private GitHub repository, `docs/DEVELOPMENT_HANDOFF.md` | Final public license remains a later distribution decision; simulator execution belongs to M1 | 2026-11-08 |
| M1 — Working upstream surgical simulation (12%) | VERIFIED / 100% | Pinned headless task runs in an isolated environment. Measure instrument motion, time, and primary surface response, persist traces and reproduce the run | [Native Omen evidence](docs/M1_NATIVE_WINDOWS.md) | Path-subset diagnostics constrain interpretation | 2026-12-28 |
| M2 — First interactive Studio experiment (8%) | VERIFIED / 100% | Bounded reset/observe/act/step/terminate/measure/replay adapter and scripted baseline, live 3D surface, browser-tested controls and export, independent rerun of exported actions | Live browser session and capture verified. All 50 exported frames matched a fresh SOFA rerun | Single local session | 2026-12-28 |
| M3 — Biological data ingestion and validation (8%) | VERIFIED / 100% | Official Allen files fetched externally. Verify checksums, permitted uses, orientation, spacing, units, labels, transforms, and a labeled slice preview | [CCF 2017 verification](docs/CCF_2017.md). 77,045,760 voxels and 671 nonzero labels, with browser-tested coronal lookup | Publishing atlas-derived media requires channel-specific terms review | 2026-12-28 |
| M4 — Anatomical mesh and simulation integration (9%) | VERIFIED / 100% | Reproducible labeled mouse-brain region mesh passes scale/orientation/quality checks, browses in Studio, and executes in the simulator | [Atlas surfaces, orthogonal cutaways, checked CA1 solid and native elastic load test](docs/M4_ANATOMY_STUDIO.md) | Material calibration and physical tool contact belong to M5 | 2026-12-28 |
| M5 — Deformable mechanics and tool contact (9%) | NUMERICAL COMPARISON VERIFIED / acceptance pending | Documented constitutive model, stable contact, force and displacement measurement, and Studio overlays with numerical and material sensitivity checks | [Three-site shared-geometry refinement, known-load control and replay](docs/M5_PROBE_CONTACT.md#three-site-refinement-comparison) | Absolute force convergence and independent force–indentation measurements remain open | 2026-12-30 |
| M6 — Physically meaningful cutting and calibration (10%) | NOT STARTED / 0% | Topology/separation method plus force/outcome comparison to independent measurements with uncertainty | None | SOFA volume tearing is WIP; carving deletion is insufficient; data needed | 2026-11-07 |
| M7 — Autonomous instrument-control environment (7%) | IN PROGRESS / verified indentation slice | Bounded Gymnasium-compatible control, deterministic seeds/resets, termination, observations, baseline | [Observation-driven, bounded CA1 indentation repeated at three sites](docs/CA1_INDENTATION_STUDIO.md) | Expand task and observation contracts beyond the verified indentation envelope | 2026-12-29 |
| M8 — LLM and robotics-policy adapters (6%) | NOT STARTED / 0% | Auditable schemas and budgets for at least one model and one lower-level policy, physics authoritative | None | M7 | 2026-11-07 |
| M9 — Reproducible benchmark suite (7%) | NOT STARTED / 0% | Held-out cases, repeated seeds, distributions, non-LLM baselines, fidelity separated from performance | None | M6–M8 | 2026-11-07 |
| M10 — Comparative experiment visualization (5%) | IN PROGRESS / verified organism slice | Compare persisted benchmark trajectories, forces, tissue states and repeated-seed distributions in Studio, with verified CLI replay | [Linked 3D organism trials, trajectory comparison, paired outcomes and Bench replay](docs/LEG_INTERVENTION.md) | Full benchmark comparison depends on M2 and M9 | 2026-12-30 |
| M11 — External validation and research release (5%) | NOT STARTED / 0% | Independent reproduction, documented calibration evidence, complete notices/provenance, research release | None | M6, M9, license decision | 2026-11-07 |
| M12 — Publication-ready research and public distribution (4%) | NOT STARTED / 0% | Reproducible paper artifacts, public package/docs/data statements, governance and release process | None | M11 | 2026-11-07 |

## 12. Overall completion percentage

**47.0% as of 2026-12-30.** M0–M4 pass their weighted acceptance criteria. The percentage
measures project scope, with scientific validation reported separately.

## 13. Known blockers and technical debt

- SOFA v24.06 logs subset mapping size errors while dispatching removal notifications. Reciprocal
  maps and face identity were checked after each action in the fixed baseline. Audit new traces
  and the upstream scoring code before using path-completion rates as experimental outcomes.
- Three atlas display surfaces have nonmanifold edges. Use the separately checked CA1 scaffold
  for the M4 elastic test. Each new anatomical simulation volume needs its own quality checks.
- The CA1 probe's modeled force is sensitive to scaffold resolution and assumed stiffness.
  Contact convergence requires a comparison that preserves the same contact surface across meshes.
- The native baseline is pinned to SOFA v24.06 and Python 3.10. Later runtime upgrades require
  repeating the smoke, baseline, and browser checks.
- `SofaCarving` removes topology elements. Force-dependent cutting requires a calibrated model.
- Official SOFA volume tearing is work in progress; no mature volumetric-cutting route is selected.
- Final InSilcision public license awaits ownership and plugin/dependency compatibility decisions.
- Canonical transforms to other atlas or anatomical frames and redistribution terms for specific
  media channels remain open.
- CI checks the core and analytic geometry fixtures. Native simulator and browser evidence is
  reproduced on the Omen.

## 14. Research roadmap and future extensions

Core and Studio advance together from the verified synthetic sheet to reconstructed mouse-brain
anatomy and then to material models and calibrated mechanics. Each stage adds an interactive experiment
when its inputs and outputs can be verified. Bench develops from the shared scripted trace into bounded
controllers, fair comparisons, and reproducible benchmarks. Studio adds comparative replay as those
benchmarks mature. Candidate later specimens include other organs, animals, insects, neural systems,
and cells. Each level has its own data and validation requirements. Neural dynamics (including possible
The Virtual Brain integration), fluids, physiology, and intervention studies each require independent
mechanistic validation. Public research distribution follows evidence and licensing review.

## 15. License, data provenance, and attribution

The original source is temporarily all-rights-reserved while the required compatibility/ownership audit is
completed; this is not yet an open-source grant. See [LICENSE](LICENSE) and [THIRD_PARTY.md](THIRD_PARTY.md).
Third-party datasets and simulator binaries are externally acquired, versioned, hashed, and kept out of Git.
Each experiment will record source URLs, release identifiers, checksums, coordinate/units metadata, mesh
hashes, simulator revisions, parameters, seeds, and required citations/notices.

## 16. Latest verified development status

The M0 CLI, tests, CI, licenses, and audit were established on 2026-11-08. On 2026-12-28 the Omen
verified the isolated native simulator, its headless baseline, a browser-operated 3D experiment,
Allen CCF annotation ingestion, and anatomy browsing with a measured SOFA load test.
See the [development handoff](docs/DEVELOPMENT_HANDOFF.md) for commands, evidence locations,
and the next acceptance task.

