# Organism Lab — Fruit fly locomotion

Studio presents a live NeuroMechFly v2 fruit fly on flat terrain. Choose a bounded walking
or turning drive, run the reference trial, inspect the walking route from above, and review
recorded poses alongside the six-leg tarsal contact raster. The browser renders the pinned
micro-CT-derived mesh parts using geometry poses measured by MuJoCo. Bench uses the same native
model and command interface to rerun the reference and replay Studio exports.

The [leg intervention lab](LEG_INTERVENTION.md) uses the same model for paired walking trials
with a reversible position-servo gain reduction, selectable anatomy, and synchronized review.

## Native Windows setup

From the repository root, prepare the isolated runtime, run a fresh reference, and start Studio.

```powershell
pwsh -NoProfile -File organism/windows.ps1 setup
pwsh -NoProfile -File organism/windows.ps1 bench
pwsh -NoProfile -File simulator/windows.ps1 studio
```

Open [Organism Lab](http://127.0.0.1:8765/organism). The local Studio server starts the CPU
MuJoCo worker on first use. The worker's interpreter, dependencies and native state are separate
from SOFA. Studio exchanges observations and bounded commands over a local process pipe.

The Omen used CPython 3.14.5, FlyGym 2.1.1 and MuJoCo 3.16.0. The independent environment lives
under `.cache/organism`, with package versions and wheel hashes in `organism/uv.lock`. The fly uses
the bundled `simplified_max2000faces` NeuroMechFly geometry, 42 active leg DOFs, the upstream
hybrid turning controller and its bundled single-leg stepping templates derived from walking
recordings. The release and model inputs used are recorded in the [third-party audit](../THIRD_PARTY.md).
[FlyGym turning tutorial](https://neuromechfly.org/2.1.1/tutorials/4d_turning_controller/)

## Reference trial and observed behavior

The reference reproduces the upstream turning tutorial's flat-ground conditioning and two
descending drive values. Seed 0 is applied on every reset. After a 0.05 s warm-up, the left/right
drive is `(1.2, 0.4)` for one second and `(0.4, 1.2)` for one second. The physics step is 0.1 ms
and Studio observes a state every 100 steps. The virtual fly changes heading in opposite
directions. Its 2 s simulation records 201 frames including reset, with a 31.75 mm path,
15.28 mm net displacement and 15.88 mm/s mean planar path speed. The first and second phases
change heading by −143.5° and +146.6° respectively. Both native reference runs produced the
same trace and `qpos`/`qvel` hashes on the Omen.

The manual controls select four preconfigured bilateral drives. Each trial permits up to three
simulated seconds. Pause finishes the current 10 ms command interval before stopping. Studio
may skip visual paints under load while retaining every sampled frame for export and review.

The native world uses millimetres and a right-handed Z-up frame. Studio uses the equivalent
Y-up frame for display. Heading change is the unwrapped yaw relative to reset. The path is the
sum of planar distances at physics steps. A footfall requires a positive normal force from
a tarsus–ground contact. Rings show the highest-load contact for each leg, projected onto the
arena. The raster samples stance at 10 ms intervals. Stride timing is calculated from successive
per-leg touchdowns at the native timestep. It filters recontacts shorter than 25 ms and reports
the median of the latest eight accepted intervals per leg. Terminal medians ranged from 41.6 to
83.3 ms in this trial. [MuJoCo simulation reference](https://mujoco.readthedocs.io/en/stable/programming/simulation.html)

These observations verify simulated locomotion and software reproducibility. The stepping
templates inform the controller. Independent recordings with matched arena and trial conditions
are needed to assess biological prediction, speed, and gait timing.

## Verify Studio and replay a capture

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.cache/playwright'
npm.cmd --prefix studio run test:organism
pwsh -NoProfile -File organism/windows.ps1 bench -Replay artifacts/organism/studio/fly-studio-trace.json -Output artifacts/organism/replay
```

Playwright exercises live steering, pausing, camera orbit, overhead path review, scrubbing,
export and mobile controls. The reference export is compared frame by frame with Bench. Bench
replays the captured commands against the model and checks each observation and dynamics hash.
The independent Omen replay matched all 201 browser frames and the headless JSONL SHA-256
`2fad6585af7aa7632203adbf77ca665bfe11e27acda72ed0e5804b561b36b923`. Choose a new output directory
to retain an earlier trace.

The model and controller remain installed from the locked wheels. Generated geometry, traces,
screenshots and recordings stay under `artifacts/` on the Omen. The scene uses upstream mesh
colors under Studio lighting, with mean colors for textured materials. Its displayed anatomy
comes from the compiled model's 69 parts and 115,158 triangles. The wings and body are visible
on the legs-only model. Pose interpolation is for display between observed frames. Independent
experiment extensions can add terrain and task comparisons through this runtime without sharing
the SOFA physics graph.
