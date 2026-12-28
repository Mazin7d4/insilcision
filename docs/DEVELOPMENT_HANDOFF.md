# InSilcision development handoff

Last verified 2026-12-28 on the HP Omen. Mainline development continues in the existing repository.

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

Open [local Studio](http://127.0.0.1:8765). One simulator session is active per server. Studio holds
the current browser capture in memory. Export before a reset or reload to retain the trajectory.
An export intended for a physics rerun must begin with a fresh Studio reset.

The **Anatomy** tab uses the local atlas pack. See [M4 build commands](M4_ANATOMY_STUDIO.md#build-and-run-on-the-omen)
to regenerate the meshes and load-test artifact with the optional atlas dependency group. Start
Studio after building the pack so the server can open its label volume and verify the provenance
of the optional CA1 response.

With the server running, the browser verification uses installed Microsoft Edge and Playwright's
recording utility. Run these from the repository root in another PowerShell window:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.cache/playwright'
npm.cmd --prefix studio exec -- playwright install ffmpeg
npm.cmd --prefix studio test
npm.cmd --prefix studio run test:atlas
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

Generated artifacts, runtime downloads, and annotation data are intentionally excluded from Git.
Preserve the license and provenance records when considering public release or demos. The previous
ThinkPad handoff remains in repository history at `4c23c78`.

## Next acceptance task

Start M5 with a bounded virtual probe contacting the verified left CA1 scaffold. Record approach,
surface contact, reaction force, displacement, and release in SOFA, with zero-load and known-load
controls. Check sensitivity to mesh spacing, timestep, and the stated material assumptions before
interpreting contact outcomes. Keep Studio's reference-geometry and simulated-response views distinct.
MuJoCo is a candidate for a future articulated organism or robotics benchmark. The next interaction
work uses the existing SOFA environment and the audited synthetic baseline as a regression check.
