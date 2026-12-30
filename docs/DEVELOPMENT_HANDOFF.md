# InSilcision development handoff

Last verified 2026-12-30 on the HP Omen. Mainline development continues in the existing repository.

## Current working slice

- **Core** loads the pinned SOFA and SOFA_ENV scenes in a native Windows Python 3.10.15 environment
  separate from the Python 3.11+ CLI. The synthetic sheet experiment measured physical instrument
  motion and changes in primary surface connectivity. [M1 reproduction](M1_NATIVE_WINDOWS.md)
- **Studio** renders real simulator vertices and triangles, the physical shaft and jaw-tip positions
  through a procedural instrument proxy, a target guide from the seeded initial surface, and measured
  state. It supports manual movement, baseline run, orbit, overlays, reset, captured-frame playback,
  and export. Edge verified desktop interaction and mobile layout on the Omen.
- **Bench** has the scripted precision-cutting baseline and an independent headless verifier for
  exported Studio actions. It matched every exported frame in the verified 49-action run. Autonomous
  policies, force-based evaluation, and repeated-seed benchmark suites come later.
- **Anatomy** uses the verified Allen CCF 2017 annotation. Studio shows its reconstructed regions,
  source slices, and a separately simulated left Field CA1 load test. The 150 µm scaffold and
  recorded simulation states stay in ignored local storage. [M4 reproduction](M4_ANATOMY_STUDIO.md)
- **Indentation** puts the registered Atlas surface, three-axis virtual instrument, live SOFA
  deformation, and measurement review in one workbench. The bounded feedback policy reproduced
  three site measurements and Bench replay matched the 167-frame browser export. A 3 µN reference
  verified conversion from solver impulses to force. [Studio workflow](CA1_INDENTATION_STUDIO.md)
  [M5 numerical evidence](M5_PROBE_CONTACT.md#fixed-geometry-numerical-verification)
- **Organism Lab** simulates NeuroMechFly v2 on flat ground in a separate native MuJoCo process.
  Studio shows the actual fly mesh poses, selectable drives, route, and tarsal contacts. Bench
  reproduces the upstream two-turn reference and replays browser captures. [Organism Lab](ORGANISM_LAB.md)
- **Leg Motor Intervention** compares a matched baseline with one reversible reduction of seven
  selected position servos. Studio links both 3D cameras and timelines. The native left-front
  25% test repeated and changed heading by −9.01° relative to baseline during the pulse. A
  right-front equal-gain control matched both traces and the previous locomotion replay stayed exact.
  [Intervention workflow and independent dataset](LEG_INTERVENTION.md)

The headless run and its independent repeat each started with 3,042 triangles and finished with 3,014.
They advanced 245 physics steps after reset (2.45 simulated seconds) and moved the tool 45.22 mm.
The browser export reproduced all 50 frames and had the same reconstructed JSONL SHA-256. Primary
surface removal is scenario-level simulation verification. SOFA logs subset-mapping size errors
during the event. The post-action audit matched all 50 frames against original triangle identity.
Reward, centerline scores, force-based cutting, volume tearing, and biological predictions need
independent evidence.

## Resume on Windows

The pinned SOFA stack is the selected Omen runtime. Use the native build for development. If a future
change has a verified Windows incompatibility, isolate and record the fallback before adopting it.

```powershell
uv sync --locked --dev
uv run --locked ruff check .
uv run --locked ruff format --check .
uv run --locked pytest
uv run --locked insilcision doctor --core-only
pwsh -NoProfile -File simulator/windows.ps1 setup
npm.cmd --prefix studio ci
pwsh -NoProfile -File simulator/windows.ps1 studio
```

Open [local Studio](http://127.0.0.1:8765). Each simulation lab initializes one shared session
when its state is first requested. The Atlas is available before the scenes load. Studio holds
the current browser capture in memory. Export before a reset or reload to retain the trajectory.
An export intended for a physics rerun must begin with a fresh Studio reset.

The **Anatomy** tab uses the local atlas pack. See [M4 build commands](M4_ANATOMY_STUDIO.md#build-and-run-on-the-omen)
to regenerate the meshes and load-test artifact with the optional atlas dependency group. Start
Studio after building the pack so the server can open its label volume and verify the provenance
of the optional CA1 response. The local server reads the 294 MiB annotation into memory once.
This avoids Windows paging stalls when extracting slices from the Fortran-order label file.

The **Indentation** tab needs the verified 225 µm scaffold in `artifacts/m5/ca1-probe-volume.npz`.
It opens the native runtime on demand. AP and LR positioning remain confined to the retracted
plane, and the same SOFA scene drives the fixed contact cycle, manual work and feedback policy.
[Probe build, native controls and sensitivity checks](M5_PROBE_CONTACT.md)

The **Organism** tab needs the separate lock under `organism/uv.lock`. Prepare it with
`pwsh -NoProfile -File organism/windows.ps1 setup` and run its reproducible reference with
`pwsh -NoProfile -File organism/windows.ps1 bench`. The main Studio command serves both labs.

With the server running, the browser verification uses installed Microsoft Edge and Playwright's
recording utility. Run these from the repository root in another PowerShell window:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.cache/playwright'
npm.cmd --prefix studio exec -- playwright install ffmpeg
npm.cmd --prefix studio test
npm.cmd --prefix studio run test:atlas
npm.cmd --prefix studio run test:probe
pwsh -NoProfile -File simulator/windows.ps1 indentation
npm.cmd --prefix studio run test:indentation
npm.cmd --prefix studio run test:organism
npm.cmd --prefix studio run test:intervention
pwsh -NoProfile -File simulator/windows.ps1 replay -Trace artifacts/studio/studio-trace.json -Output artifacts/studio-replay
```

Choose a new replay output directory for each independent rerun. The CLI can check Atlas data and
the core environment without loading SOFA. Its SOFA diagnostic reports visibility from the currently
invoked interpreter. Use `simulator/windows.ps1 smoke` to check the isolated runtime.

## Local evidence

- `artifacts/m1-omen/` and `artifacts/m1-sofa.log` contain headless state, the independent repeat,
  checksums, metrics, versions, and simulator diagnostics.
- `artifacts/studio-verified/` contains desktop and mobile screenshots, a browser recording, and the
  exported trace. `artifacts/studio-replay/` contains the independent rerun.
- `data/allen-ccf2017/` contains the pinned annotation and graph. `artifacts/ccf-2017/` contains
  the provenance report and local labeled slice.
- `artifacts/atlas/` contains the reconstructed surfaces, checked annotation array, and manifest.
  `artifacts/m4/` contains the tetrahedral scaffold, SOFA load test, and topology audit.
- `artifacts/m4-final/` contains the Atlas Studio screenshots and the combined anatomy and SOFA
  recording. `artifacts/m4-mechanics-regression/` contains the separate Mechanics regression
  capture. Review Allen's terms for the intended use of atlas-derived media.
- `artifacts/m5/probe-*/` contains the native probe traces and assumption comparisons.
  `artifacts/m5-studio/` contains the manual and scripted Studio verification, screenshots,
  demonstration, and exported trace.
- `artifacts/m5/indentation-sites/`, `artifacts/m5/indentation-verified-replay/` and
  `artifacts/ca1-indentation-verified/` contain the CA1 flagship benchmark, native browser replay,
  screenshots, recording and Studio export. Use a fresh output path for independent reruns that
  must preserve earlier evidence.
- `artifacts/m5/indentation-midpoint/` and `artifacts/m5/indentation-midpoint-compact/` contain
  both verified refinements at all three CA1 sites. The held-force change is documented in the
  [three-site comparison](M5_PROBE_CONTACT.md#three-site-refinement-comparison).
- `artifacts/organism/reference/`, `artifacts/organism/studio-verified/`, and
  `artifacts/organism/replay/` hold the native walking trial, verified Studio capture, and replay
  checks on the Omen. `fly-demo.mp4` is the full browser recording and `fly-highlight.mp4` plays
  the same capture at 2.2× speed.
- `artifacts/organism/leg-gain-lf25/`, `artifacts/organism/leg-gain-lf25-replay/` and
  `artifacts/organism/intervention-studio-final/` hold the repeated native pair, the independent
  replay, and the verified Edge export and captures. `intervention-highlight.mp4` speeds up the
  wait for solver batches and retains real footage of the interactive review.

Generated artifacts, runtime downloads, and annotation data are intentionally excluded from Git.
Preserve the license and provenance records when considering public release or demos. The previous
ThinkPad handoff remains in repository history at `4c23c78`.

## Next acceptance task

The three-site comparison on both edge-midpoint contact discretizations is complete. Use the
same sites and the 5% held-force, 10% peak-force and 25 µm onset gates for a further same-geometry
FEM refinement. Absolute force convergence remains open. Independent force–indentation curves
and specimen characterization are needed for experimental validation. The verified contact policy
and experiment review can advance independently of volumetric cutting and its diagnostics.
For Organism Lab, compare the baseline with Pratt et al.'s pinned freely walking data using the
same kinematic stance detector and body-length speed bins. Obtain the published summary file
through Dryad and verify its digest. Preserve the isolated SOFA and MuJoCo runtime interfaces.
