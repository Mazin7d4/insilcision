# Third-party audit

Status date: 2026-12-30. A record here is not permission to redistribute an upstream's code,
data, assets, or model weights. Native runtime acquisitions stay in ignored local storage.

| Component | Exact revision | Copyright / license | Intended use and linkage | Redistribution and commercial notes | Verification |
|---|---|---|---|---|---|
| [SOFA Framework](https://github.com/sofa-framework/sofa) | v26.06.00: `7c18e95d5c5f2839079892c69e7d89a313c79603`; SOFA_ENV installer target v24.06.00: `2628b9f29cf3e082a514ca591f5a998bc3b0331d` | SOFA contributors; core LGPL-2.1, with separately licensed plugins | Independently installed primary physics runtime; no copied source | Dynamic use of LGPL core is plausible, but enabled plugins must be audited individually; preserve notices and relinking rights | Release tags, official SHA-256, and docs checked; plugin-level audit open |
| [SofaPython3](https://github.com/sofa-framework/SofaPython3) | `acf138ea0a00416e27b019074bcda1bc1a158d52` | SOFA contributors; LGPL-2.1 | Independently installed Python binding tied to SOFA/Python ABI | LGPL obligations apply; distribute no binary until ABI and notice process is documented | Revision, top-level license, build requirements checked |
| [SOFA_ENV](https://github.com/ScheiklP/sofa_env) | `85bf7e05dd088b824794dda0046679df13b13e6e` | Copyright 2023 Paul Scheikl, MIT | Isolated source checkout and two tracked integration patches | The patch context carries the [upstream MIT notice](simulator/SOFA_ENV_LICENSE.txt). Upstream binaries and assets stay local | Headless Windows smoke check and synthetic-sheet experiment verified |
| [NVIDIA Medical Physics Simulation](https://github.com/isaac-for-healthcare/i4h-physics-simulation) | `86e2fd851e303d03043188ea7d56789e9577322a` | NVIDIA and contributors; top-level Apache-2.0 | Alternative backend evaluation only | Dependency, container, asset, and model licenses require separate review | Revision, repository layout, top-level license checked |
| [DiSECt](https://github.com/NVlabs/DiSECt) | `ff90165070335bb8033000373d2d20c6aac13edd` | NVIDIA; NVIDIA Source Code License | Scientific/technical reference only | Commercial compatibility and asset/data rights unresolved; integration blocked | Revision checked; full file-level audit pending |
| [Allen Mouse CCFv3](https://alleninstitute.github.io/CCF-MAP/descriptions/mouse_ccf.html) | `ccf_2017` 25 µm annotation and structure graph 1, both pinned by SHA-256 | Allen Institute; [site terms](https://alleninstitute.org/legal/terms-of-use) and [citation policy](https://alleninstitute.org/legal/citation-policy) | Local annotation and coronal lookup, acquired externally. The files and derived preview stay outside Git | Research or noncommercial use with attribution. Review commercial and social-platform terms before redistributing derived outputs | Volume, label IDs and browser lookup verified in [M3](docs/CCF_2017.md) |
| [Three.js](https://github.com/mrdoob/three.js) | npm `0.188.0` | MIT | Local Studio renderer and orbit controls, acquired by `npm ci` | Retain package MIT notice if distributing the renderer | Used by the verified Studio viewport |
| [Playwright](https://playwright.dev/) | npm `1.66.1` | Apache-2.0 | Local browser tests and recordings using Microsoft Edge | Separate test dependency, omitted from runtime delivery | Verified Studio interactions in Edge |
| [MuJoCo](https://github.com/google-deepmind/mujoco) | `3.16.0` | Apache-2.0, with third-party notices in the installed wheel | Standalone CPU organism physics worker | Keep wheel licenses and third-party notices if packaging the runtime | Native Windows walking and turning verified, wheel hash pinned in `organism/uv.lock` |
| [FlyGym / NeuroMechFly](https://github.com/NeLy-EPFL/flygym/tree/v2.1.1) | `2.1.1`, wheel SHA-256 `802e586848c37d382988fa4f95200763cddbc07da4ade22816edd253a04dd2fb` | Apache-2.0 wheel license, NeuroMechFly v2 authors | Native model from packaged `assets/model/neuromechfly/meshes/simplified_max2000faces/` and the bundled hybrid controller. Walking-template file `flygym_demo/complex_terrain/assets/single_steps_untethered.pkl` is loaded by the pinned upstream helper, SHA-256 `1e5b28bb6b3f50ac95a04773ea37af28d05e26d03bd90fdba57fa1b3eacfaf8c` | Cite the [NeuroMechFly v2 paper](https://doi.org/10.1038/s41592-024-02497-y) and preserve notices. Keep the wheel, source data, and model-derived media out of Git. Audit distribution rights for assets and recordings before public release | Local packaged meshes and templates used, with no lazy download of full-size assets |
| [NumPy](https://numpy.org/), [SciPy](https://scipy.org/), [scikit-image](https://scikit-image.org/) | `2.4.3`, platform-resolved SciPy in `uv.lock`, `0.26.0` | BSD 3-Clause | Optional atlas-build group for voxel and mesh processing. SOFA keeps its separate NumPy pin | Preserve distribution notices | Native pack, surface checks, and scaffold verified |

Before adding a dependency, record its exact version/commit, file-level exceptions, acquisition method,
required notices/citations, data/model restrictions, and commercial-use implications here.

## Native SOFA artifact

The local SOFA v24.06.00 Win64 ZIP matches the official SHA-256
`06c704106d68174ed290e9db218508847a8ba72295a9f5c4faabe83d2bd946b1`.
The run uses the SofaPython3 and SofaCarving binaries from that release, as opposed to the newer
source revisions listed in the initial upstream audit. The Python dependency set is pinned in
`simulator/requirements-win-x64.txt`. The SOFA_ENV instruments and texture load from the local
checkout. Redistribution of plugins and upstream assets requires a file-level clearance review.
[Official SOFA release](https://github.com/sofa-framework/sofa/releases/tag/v24.06.00)
