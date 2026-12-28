# M1 native Windows reproduction

The first experiment runs the pinned SOFA_ENV precision-cutting task on a 75 × 75 mm synthetic
spring-mesh sheet. The simulated scissors use the upstream Cartesian controls and `SofaCarving`
removes surface elements. The acceptance run demonstrates instrument motion and surface response
with recorded state. The upstream task's path-completion criterion is outside this baseline.

## Runtime

The Omen test host ran Windows 10 build 19045.6466 with an i7-7700HQ (8 logical processors),
approximately 16 GiB RAM, 674.6 GiB free on the work drive at setup, and a GTX 1070 with 8 GiB VRAM
and driver 566.36. SOFA ran headlessly on the CPU. The simulator uses the SOFA 24.06 Windows x64
ZIP, its bundled Python 3.10 bindings and CPython 3.10.15. The main CLI was verified separately
under CPython 3.14.0. [Official SOFA release and dependencies](https://github.com/sofa-framework/sofa/releases/tag/v24.06.00)

With Git, `uv`, PowerShell 7 and the Microsoft Visual C++ 2022 runtime available, run from the
repository root:

```powershell
pwsh -NoProfile -File simulator/windows.ps1 setup
pwsh -NoProfile -File simulator/windows.ps1 smoke
pwsh -NoProfile -File simulator/windows.ps1 experiment -Output artifacts/m1 2>&1 |
    Tee-Object artifacts/m1-sofa.log
```

Choose a fresh output directory for each experiment. Setup checks the published ZIP hash before
extracting and keeps all native binaries, source and Python dependencies under the ignored
`.cache/` directory. It loads SOFA_ENV from the pinned checkout without running its installer.
The launcher checks the checkout against the two patches in `simulator/`. The path patch accepts
Windows `Path` instances and the tracking patch passes the environment's seeded generator to
off-path resampling. The smoke check advances the upstream controllable-sphere scene through
the base stepping method because its example reward wrapper references an undefined variable.

## Omen evidence, 2026-12-28

| Check | Observed |
| --- | --- |
| Upstream sphere smoke check | Physical position moved from (50, 50, 0) to (45, 50, 0) mm in 10 steps |
| Scene reset | 1,600 vertices and 3,042 triangles after 50 settling steps |
| Baseline | 49 actions, 245 physics steps after reset, 2.45 s of simulated time |
| Physical instrument | 45.2223 mm net displacement |
| Primary triangle buffer | 3,042 → 3,014 triangles, with first removal at action 12 |
| Lowest surface Z | −11.5908 → −7.5213 mm in the upstream coordinate frame |
| Upstream instability flag | Clear at the 49 sampled action boundaries |
| Same-host reproduction | Byte-identical JSONL traces across two fresh scene builds |

Both traces had SHA-256 `37dc9232bd8fb9e74d77efe3369b9e637b96f6b8cc14479bf397edfad5826713`.
The output contains `config.json` with environment versions and source/binary hashes,
`state.jsonl` and `replay-state.jsonl` with actions and observed states, and `result.json`
with measured outcomes. Full SOFA startup and stepping diagnostics are in the captured log.

SOFA reported `SubsetTopologicalMapping` point and triangle size errors during carving. The
acceptance run verifies the primary triangle buffer directly, checking indices, finite observations,
surface counts and time progression. Path-subset counts, precision scores, and reward-based
completion remain unverified. This is scenario-level simulation verification of surface removal.
Forces, fracture mechanics and biological predictive behavior require separate validation.

The later M4 audit verified exact subset membership after each action in this baseline.
[Topology audit and remaining scope](M4_ANATOMY_STUDIO.md#synthetic-cutting-topology-diagnostics)
