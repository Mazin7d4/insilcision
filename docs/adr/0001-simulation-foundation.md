# ADR 0001: Primary simulation foundation

- Status: accepted for initial integration
- Date: 2026-11-07
- Decision owner: founding implementation

## Context

InSilcision needs deformable mechanics, collision/contact, instrument control, topology changes,
measurements, reproducible stepping, and a route to Gymnasium-style research tasks. The initial host is
Windows with Python 3.14, no WSL or SOFA runtime, and limited free disk. Backend ABI requirements must
therefore be isolated from the lightweight CLI.

## Evidence and comparison

| Candidate | Useful evidence | Constraint | Decision |
|---|---|---|---|
| SOFA directly | Mature component-based biomechanics engine; FEM, constraints, collision, topology infrastructure; current official release v26.06.00 is tag `7c18e95d5c5f2839079892c69e7d89a313c79603` | Integration work is larger; SofaPython3 is compiled against a specific Python ABI; plugins have separate licenses | Primary engine |
| SOFA + SOFA_ENV | Existing Gymnasium-oriented surgical tasks including precision cutting and dissection; MIT task layer; controllable instruments and task metrics | Current installer pins SOFA v24.06 and Python 3.10; precision cutting uses `SofaCarving` element/triangle removal, not a validated fracture/cutting law | First executable integration target, pinned in an isolated environment |
| NVIDIA Medical Physics Simulation | Active healthcare simulation repository; Apache-2.0 top level; catheter, numerical, and neural simulation areas | NVIDIA/Isaac dependency footprint, GPU/container assumptions, and less direct alignment with the first verified SOFA_ENV task | Evaluate later as an alternative backend, not co-adopted now |
| SOFA Tearing plugin | Surface tearing available; stress-driven tearing APIs | Official documentation says tetrahedral volume tearing needs MeshRefinement, is work in progress, and is TRL 3 | Research track only; not a production cutting claim |
| DiSECt | Relevant differentiable, force-dependent cutting research | NVIDIA Source Code License and compatibility/maintenance questions | Reference only until audit and a demonstrated need |

## Decision

Use SOFA + SofaPython3 as the primary physics backend. First execute the pinned SOFA_ENV precision-cutting
task to validate loading, control, stepping, state extraction, and artifact capture. Treat its carving-based
topology removal as software/simulation behavior only. Do not call it physically meaningful or biologically
validated cutting.

Keep the core CLI independent of SOFA imports. The simulator adapter will be narrow: reset, observe, act,
step, terminate, measure, and replay. It will not attempt a universal abstraction over every physics engine.

## Consequences

- The core package can run on ordinary Python while SOFA uses a pinned ABI-compatible environment.
- M1 acceptance requires a real headless SOFA_ENV execution, not a mock or analytical substitute.
- M6 requires calibrated force/topology evidence beyond `SofaCarving` deletion.
- A future NVIDIA backend must justify its operational and scientific complexity with a concrete use case.

## Compatibility gate for M1

The official SOFA v26.06.00 Windows binary is built for Python 3.12 and has published SHA-256
`b60889416a70e0f18638995ba53f1fadcdb1eef9c8a9936a1ed31f3523fca7b5`. The audited SOFA_ENV installer
instead downloads SOFA v24.06.00 (tag `2628b9f29cf3e082a514ca591f5a998bc3b0331d`), requires Python 3.10,
and rejects a machine architecture string other than `x86_64`; this host reports `AMD64`. Therefore the
automatic Windows installer is not a verified path. M1 must use either a manually assembled v24.06/Python
3.10 environment or demonstrate SOFA_ENV compatibility with v26.06/Python 3.12. The choice must be executed
and tested before it becomes an installation instruction.

## Native Windows result, 2026-12-28

The Omen verified the SOFA v24.06.00 Win64 ZIP and isolated CPython 3.10.15 against the pinned
SOFA_ENV checkout with two small compatibility corrections. This setup is the selected Omen
development environment. It uses headless CPU physics and keeps the core CLI in a separate Python
environment. The measured result, reproducible setup, and subset-mapping limitations are documented
in [M1 native Windows reproduction](../M1_NATIVE_WINDOWS.md).

The first Studio slice uses a loopback HTTP service within the isolated simulator process. UI
commands and measurements go through the same session interface as the headless baseline.
Three.js handles camera and presentation. The viewer receives the current surface connectivity
and vertex positions from SOFA and renders a procedural instrument proxy from actual simulator
pose and jaw-tip data. Local sequential requests are sufficient for this measured experiment.
Captured frames can be scrubbed in Studio and verified by independently rerunning exported actions.

## Articulated-model candidate

SOFA remains the backend for deformable tissue and surgical mechanics. Review MuJoCo when an
articulated organism, tendon or actuator model, or robotics-policy benchmark has defined inputs
and independent reference checks. A pilot should use an isolated runtime and emit the same
experiment provenance, units, actions, and evidence levels for Bench and Studio. Adoption depends
on compatibility, licensing, measured performance on the Omen, and comparison with a reproducible
baseline. [MuJoCo engine overview](https://mujoco.readthedocs.io/en/stable/)

