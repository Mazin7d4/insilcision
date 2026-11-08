# Third-party audit

Status date: 2026-11-07. A record here is not permission to redistribute an upstream's code,
data, assets, or model weights. InSilcision currently copies none of the listed source or data.

| Component | Exact revision | Copyright / license | Intended use and linkage | Redistribution and commercial notes | Verification |
|---|---|---|---|---|---|
| [SOFA Framework](https://github.com/sofa-framework/sofa) | v26.06.00: `7c18e95d5c5f2839079892c69e7d89a313c79603`; SOFA_ENV installer target v24.06.00: `2628b9f29cf3e082a514ca591f5a998bc3b0331d` | SOFA contributors; core LGPL-2.1, with separately licensed plugins | Independently installed primary physics runtime; no copied source | Dynamic use of LGPL core is plausible, but enabled plugins must be audited individually; preserve notices and relinking rights | Release tags, official SHA-256, and docs checked; plugin-level audit open |
| [SofaPython3](https://github.com/sofa-framework/SofaPython3) | `acf138ea0a00416e27b019074bcda1bc1a158d52` | SOFA contributors; LGPL-2.1 | Independently installed Python binding tied to SOFA/Python ABI | LGPL obligations apply; distribute no binary until ABI and notice process is documented | Revision, top-level license, build requirements checked |
| [SOFA_ENV](https://github.com/ScheiklP/sofa_env) | `85bf7e05dd088b824794dda0046679df13b13e6e` | Copyright 2023 Paul Scheikl; MIT | Isolated dependency and first task integration; no copied source | MIT notice must accompany substantial redistribution. Bundled SOFA binaries retain their own terms | Source clone, license, `setup.py`, precision-cutting scene checked |
| [NVIDIA Medical Physics Simulation](https://github.com/isaac-for-healthcare/i4h-physics-simulation) | `86e2fd851e303d03043188ea7d56789e9577322a` | NVIDIA and contributors; top-level Apache-2.0 | Alternative backend evaluation only | Dependency, container, asset, and model licenses require separate review | Revision, repository layout, top-level license checked |
| [DiSECt](https://github.com/NVlabs/DiSECt) | `ff90165070335bb8033000373d2d20c6aac13edd` | NVIDIA; NVIDIA Source Code License | Scientific/technical reference only | Commercial compatibility and asset/data rights unresolved; integration blocked | Revision checked; full file-level audit pending |
| [Allen Mouse CCFv3](https://alleninstitute.github.io/CCF-MAP/descriptions/mouse_ccf.html) | Dataset release to be pinned at ingestion | Allen Institute; data-specific terms | Future external download into user storage; never bundled by default | Commercial reuse and redistribution terms must be confirmed for each file and service | Not yet integrated; terms audit open |

Before adding a dependency, record its exact version/commit, file-level exceptions, acquisition method,
required notices/citations, data/model restrictions, and commercial-use implications here.

