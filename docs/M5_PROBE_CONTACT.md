# M5 live CA1 probe contact

Studio's Probe lab runs a virtual spherical probe against a deformable left Field CA1 scaffold.
The same native SOFA scene supports manual approach, retraction and hold controls, a scripted
contact cycle, and the headless benchmark. Probe movement is bounded along the dorsal–ventral
axis. Every command advances a fixed simulation step and returns measured surface geometry.
Studio plots the force history, displays the current tip–surface gap and displacement, and can
export the actions and observations.

## Reproduce on native Windows

Use the verified M4 atlas pack and native SOFA environment.

```powershell
uv run --locked --group atlas python -m insilcision.ccf_volume artifacts/atlas artifacts/m5/ca1-probe-volume.npz --stride 9
pwsh -NoProfile -File simulator/windows.ps1 probe
pwsh -NoProfile -File simulator/windows.ps1 studio
```

Go to the [Probe lab](http://127.0.0.1:8765/probe). The volume builder verifies the local pack's
label hash. The live scaffold samples at 225 µm. It retains 453 sampled cells, after removing
two cells at edge-only contacts, and contains 2,718 positive-volume tetrahedra and 748 surface
vertices. The boundary has no open edges or edges incident to more than two faces. The 150 µm
scaffold from M4 remains available to the headless benchmark.
[Atlas and scaffold evidence](M4_ANATOMY_STUDIO.md)

For an independent check of the timestep, scaffold resolution, and material assumption, run
these commands into fresh directories.

```powershell
pwsh -NoProfile -File simulator/windows.ps1 probe -HalfStep -Output artifacts/m5/probe-half
pwsh -NoProfile -File simulator/windows.ps1 probe -Volume artifacts/m4/ca1-volume.npz -Output artifacts/m5/probe-fine
pwsh -NoProfile -File simulator/windows.ps1 probe -YoungPa 3000 -Output artifacts/m5/probe-stiffer
```

The desktop/mobile browser test uses `npm.cmd --prefix studio run test:probe` with Playwright's
Edge setup from the [handoff](DEVELOPMENT_HANDOFF.md). It checks real manual contact, viewport
orbit, the rest outline, reset, rejected stale and out-of-range commands, and a live scripted
cycle. The exported browser forces and displacements agree with the native headless trace on
every step at the test tolerances.

## Contact and measurement

SOFA solves frictionless unilateral constraints between the
0.30 mm spherical tip and collision triangles, edges, and points on the deformable boundary.
The 15 µm contact distance is the solver's separation margin. The reported tip–surface gap is
calculated independently from the tip center to the nearest triangle on the deformed surface,
minus the tip radius. An active contact means a positive solved normal constraint above the
measurement tolerance. Counts describe solver rows rather than surface area.

In the pinned native pipeline, the solver's `constraintForces` buffer contains impulses. The
probe reaction is the sum of the active impulses projected through the probe Jacobian, divided
by the step duration. A separate sphere-on-plane control balanced a known 3.000 µN load at both
5 ms and 2.5 ms timesteps. This test catches a force-versus-impulse conversion error and verifies
the reaction sign. [SOFA constraint solver implementation](https://github.com/sofa-framework/sofa/blob/2628b9f29cf3e082a514ca591f5a998bc3b0331d/Sofa/Component/Constraint/Lagrangian/Solver/src/sofa/component/constraint/lagrangian/solver/GenericConstraintSolver.cpp)

The scene uses a homogeneous corotational elastic model with assumed Young's modulus of
1.5 kPa, Poisson ratio 0.40, and density 1,000 kg/m³. The ventral support boundary is fixed.
Rayleigh damping stabilizes the modeled motion. Studio displays displacement from the rest
surface at physical scale and interpolates between consecutive observed poses for display.
The atlas supplies geometry. The material coefficients, support, and contact offset describe
the virtual experiment and have no experimental biological calibration.

## Verified Omen evidence

Each configuration reproduced its full measured action trace and deformed-surface hashes on
the same host. The 5 ms main cycle contains 164 steps over 0.82 simulated seconds, with first
contact at 0.400 mm travel. The clear phase had zero reaction. At the end of the hold, the gap
was 15.0 µm and two constraints were active. Retraction and settling returned the reaction to
zero and the maximum surface displacement to about 0.093 µm. The minimum tetrahedral
volume ratio during the main run was 0.9716, with zero measured support drift. The headless
median and 95th-percentile step times were 42.0 ms and 50.4 ms on the Omen.

| Configuration | Held reaction | Held maximum surface displacement | Peak reaction |
| --- | ---: | ---: | ---: |
| 225 µm scaffold, 5 ms, 1.5 kPa | 0.944 µN | 407.12 µm | 8.934 µN |
| 225 µm scaffold, 2.5 ms, 1.5 kPa | 0.944 µN | 407.19 µm | 9.102 µN |
| 150 µm scaffold, 5 ms, 1.5 kPa | 0.513 µN | 320.53 µm | 3.253 µN |
| 225 µm scaffold, 5 ms, 3.0 kPa | 1.891 µN | 407.19 µm | 13.368 µN |

Timestep refinement preserved the held response closely in this run. Changing the voxel
scaffold also changed the sampled contact geometry and support, so the resolution comparison
measures the combined sensitivity. The substantial force difference leaves mesh convergence
open. A comparison on different finite-element discretizations of a shared contact surface
can isolate the mesh effect. Independent measured force–indentation data is needed for
material and contact validation.

The live probe uses fixed topology. Its force measurement relies on the force-reference
control and the current contact Jacobian. The separate synthetic-carving event diagnostics
and their scoped baseline audit remain documented in [M4](M4_ANATOMY_STUDIO.md#synthetic-cutting-topology-diagnostics).

## Local artifacts

- `artifacts/m5/probe-bench/`, `probe-half/`, `probe-fine/`, and `probe-stiffer/` under
  the same parent contain the native trace and summary for each run.
- `artifacts/m5-studio/` contains the recorded browser experiment, screenshots and export.

Atlas-derived meshes and these captures stay in local research storage. [Allen terms and attribution](CCF_2017.md)
