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
- The first anatomy input is the verified Allen CCF 2017 annotation. A local coronal preview supports
  label lookup. The file and ontology stay in ignored storage. [M3 reproduction](CCF_2017.md)

The headless run and its independent repeat each started with 3,042 triangles and finished with 3,014.
They advanced 245 physics steps after reset (2.45 simulated seconds) and moved the tool 45.22 mm.
The browser export reproduced all 50 frames and had the same reconstructed JSONL SHA-256. Primary
surface removal is scenario-level simulation verification. SOFA logs subset-mapping size errors
during carving, so path-subset metrics and success ratings remain unverified. Force-based cutting,
volume tearing, and biological predictions need independent evidence.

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

With the server running, the browser verification uses installed Microsoft Edge and Playwright's
recording utility. Run these from the repository root in another PowerShell window:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.cache/playwright'
npm.cmd --prefix studio exec -- playwright install ffmpeg
npm.cmd --prefix studio test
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

Generated artifacts, runtime downloads, and annotation data are intentionally excluded from Git.
Preserve the license and provenance records when considering public release or demos. The previous
ThinkPad handoff remains in repository history at `4c23c78`.

## Next acceptance task

Start M4 with a small labeled mouse-brain ROI such as Field CA1 (Allen ID 382). Extract a reproducible
surface from the checked annotation, preserving hemisphere, physical spacing, and atlas axes.
Measure component count, bounds, manifold and boundary quality, and source-to-mesh correspondence.
Inspect the surface and label in Studio as reconstructed atlas anatomy. Then build a documented
simulator-ready volume for that ROI and report its mechanical assumptions and stability separately.
The synthetic baseline is the regression check while the anatomy pipeline changes.
