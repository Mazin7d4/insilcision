# M5 live CA1 probe contact

Studio's Probe lab runs a virtual spherical probe against a deformable left Field CA1 scaffold.
The same native SOFA scene supports manual three-axis positioning, a scripted contact cycle,
feedback-driven indentation, and the headless benchmarks. Lateral motion is limited to the
retracted plane. Every command advances a fixed simulation step and returns measured geometry.
Studio plots the force history, displays the current tip–surface gap and displacement, and can
export the actions and observations. [CA1 Indentation Studio workflow](CA1_INDENTATION_STUDIO.md)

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

Timestep refinement preserved the held response closely in this run. The 150 µm voxel comparison
changes the sampled contact geometry and support as well as element size.

## Fixed-geometry numerical verification

The 225 µm scaffold is the common rest domain. Centroid refinement splits each tetrahedron into
four elements without dividing any original face. Edge-midpoint refinement creates eight
elements per parent and fixes the new midpoint of each already-fixed surface edge. That retains
the original piecewise-linear support. The first two refinements keep the original collision
triangles and point candidates. The refined-skin comparison subdivides each original triangle
into four coplanar triangles and adds only its boundary midpoints to the collision points. A SOFA
subset mapping connects the collision mesh to the FEM model. All runs retain the same material,
tip, timestep, and 164-step command sequence.
[SOFA subset mapping reference](https://sofa-framework.github.io/doc/components/mapping/linear/subsetmapping/)

```powershell
uv run --locked --group atlas python simulator/probe_mesh.py artifacts/m5/ca1-probe-volume.npz artifacts/m5/ca1-centroid.npz centroid
uv run --locked --group atlas python simulator/probe_mesh.py artifacts/m5/ca1-probe-volume.npz artifacts/m5/ca1-midpoint.npz midpoint
uv run --locked --group atlas python simulator/probe_mesh.py artifacts/m5/ca1-probe-volume.npz artifacts/m5/ca1-midpoint-compact.npz midpoint-skin
pwsh -NoProfile -File simulator/windows.ps1 probe -Volume artifacts/m5/ca1-centroid.npz -Output artifacts/m5/verify-centroid
pwsh -NoProfile -File simulator/windows.ps1 probe -Volume artifacts/m5/ca1-midpoint.npz -Output artifacts/m5/verify-midpoint
pwsh -NoProfile -File simulator/windows.ps1 probe -Volume artifacts/m5/ca1-midpoint-compact.npz -Output artifacts/m5/verify-midpoint-compact
```

| Discretization | Tetrahedra | Contact triangles | Held force | Peak force | Held surface displacement | Min. volume ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 2,718 | 1,492 | 0.9444 µN | 8.934 µN | 407.12 µm | 0.9716 |
| Centroid | 10,872 | 1,492 | 0.9441 µN | 8.949 µN | 407.53 µm | 0.9720 |
| Edge midpoint, original contact mesh | 21,744 | 1,492 | 0.6990 µN | 6.901 µN | 397.85 µm | 0.9096 |
| Edge midpoint, refined contact mesh | 21,744 | 5,968 | 0.6990 µN | 6.868 µN | 398.07 µm | 0.9364 |

Each configuration repeated its 164-step trace and surface hashes exactly across two runs. First
contact occurred at 0.400 mm travel, with zero reaction after release in every configuration.
All refined elements retain positive volume and support drift stayed below the observation limit.
Edge-midpoint refinement reduced held force by 26.0% and peak force by roughly 23% relative to the
original. Changing the contact triangulation on that same refined FEM model affected held force
by less than 0.01% in this trajectory. The refined skin also samples displacement at additional
surface nodes. The first attempt mapped every refined FEM node into the collision model and hit a
native allocation error on the Omen. The compact skin above completed with 3,125 collision points
of 5,237 FEM nodes. The original scaffold remains the interactive configuration.

The centroid split retains the original inter-element faces, so its agreement is a limited
enrichment check. The 26% shift with edge refinement leaves absolute force convergence open.
Interpret the measured spread as scenario-specific numerical sensitivity. Statistical intervals
and generalization to other sites require independent checks.

Independent force–indentation data are unavailable here. Experimental acceptance needs a
characterized compliant reference, measured tip geometry, rate and preload, support conditions,
calibration and measurement uncertainty, and repeated force–indentation curves. Quantify these
errors separately from numerical refinement and the assumed elastic coefficients. Validating a
compliant reference would leave independent brain-material and biological prediction evidence open.

## Three-site refinement comparison

The [CA1 indentation protocol](CA1_INDENTATION_STUDIO.md) places the same virtual sphere at
the center and offsets of ±100 µm on both AP and LR. At each site it seeks first resolved contact,
advances 100 µm farther, holds for 0.16 s, retracts, and settles for 0.40 s. We retain the same
reference geometry, support, material, contact distance, timestep, and speed. The original
2,718-tetrahedron configuration is the Studio baseline. Both edge-midpoint configurations use
21,744 tetrahedra and differ in collision surface tessellation.

```powershell
pwsh -NoProfile -File simulator/windows.ps1 indentation -Volume artifacts/m5/ca1-midpoint.npz -Output artifacts/m5/indentation-midpoint
pwsh -NoProfile -File simulator/windows.ps1 indentation -Volume artifacts/m5/ca1-midpoint-compact.npz -Output artifacts/m5/indentation-midpoint-compact
```

All nine site/configuration pairs repeated their full traces and surface hashes exactly on the
Omen. The two midpoint configurations have identical FEM coordinates, connectivity and fixed
node IDs. Their collision meshes contain 1,492 and 5,968 triangles respectively. The table shows
end-of-hold reaction and cycle-peak reaction in µN. Both are magnitudes of the solver reaction.

| Site (AP / LR offset) | Onset travel, all meshes | Original held / peak | Midpoint held / peak | Midpoint, refined skin held / peak |
| --- | ---: | ---: | ---: | ---: |
| Center (0 / 0 µm) | 0.400 mm | 0.7487 / 8.934 | 0.5487 / 6.901 | 0.5508 / 6.868 |
| Anterior-left (−100 / −100 µm) | 0.475 mm | 0.2718 / 3.110 | 0.1998 / 2.614 | 0.1999 / 2.569 |
| Posterior-right (+100 / +100 µm) | 0.275 mm | 0.1565 / 2.707 | 0.1161 / 2.399 | 0.1162 / 2.441 |

On the original collision mesh, edge-midpoint FEM refinement lowered held force by 25.8–26.7%
and peak force by 11.4–22.8%. On the same refined FEM, subdividing the collision skin changed
held force by at most 0.39% and peak force by at most 1.74%. All trials completed the hold and
retracted to zero reaction. Support drift was zero in the traces and the minimum element volume
ratio was 0.9600 across the three-site runs. The held-force spread shows that absolute force
convergence is still open. The original mesh remains the interactive model.

For the next shared-geometry refinement, use **5% held-force change**, **10% cycle-peak change**,
and **one axial command step (25 µm) in onset travel** as numerical screening tolerances at
all three sites. Repeat each trace, confirm positive element volumes, and check that the reaction
clears after release. These engineering gates define the next comparison. Material calibration
and biological predictive validation need independent evidence.

The live probe uses fixed topology. Its force measurement relies on the force-reference
control and the current contact Jacobian. The separate synthetic-carving event diagnostics
and their scoped baseline audit remain documented in [M4](M4_ANATOMY_STUDIO.md#synthetic-cutting-topology-diagnostics).

## Local artifacts

- `artifacts/m5/probe-bench/`, `probe-half/`, `probe-fine/`, and `probe-stiffer/` under
  the same parent contain the native trace and summary for each run.
- `artifacts/m5/verify-centroid/`, `artifacts/m5/verify-midpoint/` and
  `artifacts/m5/verify-midpoint-compact/` contain the shared-geometry comparison traces. The
  generated refined volumes stay under `artifacts/m5/`.
- `artifacts/m5/indentation-sites/`, `artifacts/m5/indentation-midpoint/` and
  `artifacts/m5/indentation-midpoint-compact/` contain the three-site trials and their native reports.
- `artifacts/m5-studio/` contains the recorded browser experiment, screenshots and export.

Atlas-derived meshes and these captures stay in local research storage. [Allen terms and attribution](CCF_2017.md)
