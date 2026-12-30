# CA1 Indentation Studio

Choose a position on the dorsal face of the left Field CA1 scaffold, measure a held reaction
after 100 µm of probe travel beyond first resolved contact, then watch the model recover after
retraction. This is a simulation-only indentation experiment on a reconstruction from the Allen
CCF, using assumed elastic properties. Studio renders the actual deformed SOFA boundary and tip
positions at physical scale. The higher-resolution Atlas overlay is a static anatomical reference
registered in the same millimetre coordinates. The lab checks the atlas-pack hash before drawing it.

## Run and inspect

Build the [M5 scaffold](M5_PROBE_CONTACT.md#reproduce-on-native-windows), then start Studio.
Open [Indentation](http://127.0.0.1:8765/probe) and reset the scene to begin a reproducible capture.

- Use the directional controls or W/S and A/D to choose a site within ±225 µm in AP and LR.
  Sideways translation is confined to full retraction and requires a modeled tip–surface gap
  of at least 75 µm at the proposed position. Down/up move along DV and Space advances physics in place.
- Use **Atlas reference** to compare the live scaffold with the reconstructed CA1 surface and
  **Rest outline** to compare current and rest mechanics geometry.
- Use **Run indentation** to seek contact, load 100 µm farther, hold for 0.16 simulated seconds,
  retract, and observe recovery for 0.40 seconds. The Core policy advances one bounded command per
  fresh observation and reports travel exhaustion, force threshold, or loss of held contact.
  Reaction above 15 µN triggers retraction on the next command. The solver can cross this
  step-sampled guard before it reacts. Material calibration requires independent data.
- **Review capture** scrubs recorded geometry without advancing physics. **Export trace** keeps
  model provenance, commands, and observations for independent replay. The suggested contact
  cycle remains a separate regression trajectory within the same experiment.

## Reproduce the native evidence

```powershell
pwsh -NoProfile -File simulator/windows.ps1 indentation
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.cache/playwright'
npm.cmd --prefix studio run test:indentation
pwsh -NoProfile -File simulator/windows.ps1 indentation -Trace artifacts/ca1-indentation-studio/ca1-indentation-export.json -Output artifacts/m5/indentation-browser-replay
```

Two native runs at each site reproduced all commands, observations, and deformed-surface hashes.
The reported force and maximum surface displacement are the end-of-hold values. The travel
origin is the fully retracted virtual probe plane. All three runs ended with zero reaction.

| Site offset AP / LR | First contact travel | Target travel | Held reaction | Held maximum surface displacement | Captured frames |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0 / 0 µm | 0.400 mm | 0.500 mm | 0.749 µN | 219.5 µm | 153 |
| −100 / −100 µm | 0.475 mm | 0.575 mm | 0.272 µN | 164.6 µm | 167 |
| +100 / +100 µm | 0.275 mm | 0.375 mm | 0.156 µN | 135.4 µm | 151 |

The values describe selected sites on one approximation of the same geometry. They are sensitive
to surface sampling, support, discretization, and the material assumption. The model assigns
the same elastic parameters at every site. The displacement overlay shows motion from rest.
[Numerical uncertainty and experimental requirements](M5_PROBE_CONTACT.md#fixed-geometry-numerical-verification)

## Organism laboratory entry criteria

Keep SOFA as the deformable surgical mechanics backend. Begin the future organism laboratory as
an isolated native-runtime evaluation of MuJoCo and NeuroMechFly/FlyGym. The first experiment
should replay a pinned fly locomotion reference and report speed, stride timing and foot contacts
as outcomes for later policy comparisons. Audit runtime and model licenses,
data rights, axes, simulation steps, and reset behavior before bringing assets into the project.
Share the Studio specimen presentation and Bench provenance and trace conventions after an
independent native run demonstrates that they fit both backends. Keep the physics graphs and
runtime dependencies separate. [MuJoCo documentation](https://mujoco.readthedocs.io/en/stable/overview.html) [NeuroMechFly documentation](https://neuromechfly.org/2.1.1/)
