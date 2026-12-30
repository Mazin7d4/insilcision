# Organism Lab — Leg motor intervention

The intervention lab compares two independent instances of the same pinned NeuroMechFly model.
Both use seed 0, the same reset and warm-up, the same flat arena, and constant symmetric walking
drive `(1, 1)`. Select any of the six legs. The modified trial scales the proportional gain of
its seven MuJoCo joint position servos from 0.40 to 1.20 simulated seconds. The original gains
are restored for the remainder of the 1.60 s trial. Available gains are 25%, 50%, 75%, and
100% of nominal. The last setting is the equal-gain control.

Each position servo uses a fixed gain and affine bias. The code scales `gainprm[0]` and the
matching `biasprm[1]` together, retaining the position-error equation. The Omen model has a
nominal gain of 45 in native actuator units and uses 11.25 at the 25% setting. The force limits,
passive joint properties, and adhesion actuators retain their model settings. Changes in other
legs can emerge through the closed-loop controller and contact mechanics. The two trajectories
can remain different after gain restoration. This models an actuator parameter intervention
only. Biological effects would require a separately validated correspondence.
[MuJoCo position actuator reference](https://mujoco.readthedocs.io/en/stable/XMLreference.html#actuator-position)

## Native evidence

The left-front 25% pair reproduced exactly over two independently reset CPU trials on the
Omen. Both trials had 161 observed frames, including reset. All observations through the
pre-intervention interval were identical, the modified solver state diverged during the
reduction, and the seven original gains were restored exactly. The recorded gain at each
sample describes the preceding 10 ms integration interval.

| Phase | Mean speed, baseline / modified | Heading change, baseline / modified | Left-front sampled stance, baseline / modified |
| --- | ---: | ---: | ---: |
| Before (0.00–0.40 s) | 17.39 / 17.39 mm/s | +17.12 / +17.12° | 62.5 / 62.5% |
| Reduced (0.40–1.20 s) | 20.51 / 20.20 mm/s | −5.74 / −14.75° | 52.5 / 52.5% |
| Restored (1.20–1.60 s) | 20.03 / 20.00 mm/s | −3.11 / −0.93° | 50.0 / 50.0% |

During the pulse the modified trial changed heading by −9.01° relative to baseline and mean
planar speed by −0.30 mm/s. The target foot's sampled stance fraction was equal in this run.
These outcomes describe the specified simulation. A repeated seed is a numerical verification
check, while effect distributions require multiple seeds and experimental comparisons.

## Run and review

```powershell
pwsh -NoProfile -File organism/windows.ps1 intervention -Leg LF -Gain 25
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.cache/playwright'
npm.cmd --prefix studio run test:intervention
pwsh -NoProfile -File organism/windows.ps1 intervention -Replay artifacts/organism/intervention-studio/leg-intervention-studio.json -Output artifacts/organism/intervention-replay
```

Open the [intervention tab](http://127.0.0.1:8765/organism/intervention) from a running Studio
server. Click a mesh segment to inspect its identity and select the corresponding leg, or use
the keyboard-accessible leg buttons. The two specimen cameras orbit together. The overhead
view uses a common path scale. The shared timeline scrubs both observed poses, heading traces,
and per-phase outcomes. Review playback is at 0.4× simulation time. Keep browser exports and
native evidence in ignored local storage.

Profiling 4,000 native steps attributed 8.4 s of a 13.5 s profiled advance to the FlyGym hybrid
controller and 1.0 s to MuJoCo integration. The runtime keeps the controller and integrator
intact. It retains all native stance observations while collecting contact locations only for
display samples, and transfers eight samples at a time. Pause stops after the current 80 ms
simulated block. Within the same worker, subsequent interventions reuse a completed baseline
trace with the same model, seed, and drive. A cached
pair executes 16,000 physics steps instead of 32,000. An isolated full two-instance pair took
62.1 s on the Omen, excluding model construction. Studio shares decoded geometry between both
views and refreshes their shadow maps when observed poses change. At 1440 × 1000 in Edge on the
Omen's GTX 1070, 90 animation callbacks during linked orbit had a median interval of 13.3 ms and
a 95th-percentile interval of 13.6 ms. The renderer limits redraws to one per 30 ms during motion.

Edge verification exercised direct tibia selection, pause and resume, linked orbit, the overhead
comparison, timeline review, and touch controls at 390 px. The independent native replay matched
all 161 observations per trial in the browser export, with canonical SHA-256
`f792f50ed7a0cedddffc652fcfcc2f13d19d7a20d3fa9b18385927752ad82317`. A right-front 100% control
reused the baseline, with both traces identical. The original two-turn locomotion capture also
replayed exactly. The SOFA probe advanced 0.025 mm and reset through its existing route on the
same server.

## Independent walking reference selected for validation

Select Pratt, Lee, Chou and Tuthill's wild-type Berlin freely walking data, Dryad DOI
`10.5061/dryad.mpg4f4r73`, public version 7 dated 2026-12-16, API version ID `479359`, under
CC0-1.0. The freely walking cohort contains top-down 150 fps tracking of male flies in a
featureless arena. It provides independent thorax and six distal leg-tip observations in a
setting closer to the simulated flat arena than tethered or treadmill conditions.
[Dataset and file descriptions](https://datadryad.org/dataset/doi:10.5061/dryad.mpg4f4r73)
[Versioned file metadata](https://datadryad.org/api/v2/versions/479359/files)

Start with the `bowl` forward-walking subset of `figure_S1_data.zip`, file ID `5098049`,
published SHA-256 `12bf0cc67459dac88de36f60c3c52ba136c5d2f01bb9f77901e0885a9dfea294`.
It provides stride frequency and stance/swing durations grouped by leg pair and body-length
speed. For individual trajectory reconstruction, `wt_berlin_freely_walking_dataset.csv`, file
ID `5098052`, is listed as 34,433,205 bytes, while its API digest is the SHA-256 of an empty
file. Verify a corrected digest or record a locally verified digest before incorporating that
file. The official file endpoint requires authorized download access, so the selection and
published metadata are recorded here and the validation comparison remains pending.

Compare simulated forward-walking bouts in the same speed bins after projecting and resampling
simulated keypoints to 150 fps. Use the same kinematic stance detector on both sets and retain
MuJoCo normal-force contact as a separate diagnostic. Report differences in anatomy, genotype,
and sex, and treat trajectory-level variation separately from fly-level variation where
identities are unavailable. This dataset qualifies a baseline gait comparison. Perturbation
validation would require an independent experiment with a justified mapping to the modeled gain.
[Walking study](https://doi.org/10.1016/j.cub.2024.08.006)
