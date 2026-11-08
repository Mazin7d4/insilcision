"""Audited upstream records pinned to the evidence gathered for M0."""

from __future__ import annotations

from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class Upstream:
    name: str
    url: str
    revision: str
    license: str
    role: str
    disposition: str
    verification: str

    def as_dict(self) -> dict[str, str]:
        return asdict(self)


UPSTREAMS = (
    Upstream(
        name="SOFA Framework",
        url="https://github.com/sofa-framework/sofa",
        revision="7c18e95d5c5f2839079892c69e7d89a313c79603",
        license="LGPL-2.1 core; component licenses require per-plugin review",
        role="Primary deformable-physics engine",
        disposition="selected; independently installed",
        verification="v26.06.00 tag and official binary documentation checked 2026-11-08",
    ),
    Upstream(
        name="SofaPython3",
        url="https://github.com/sofa-framework/SofaPython3",
        revision="acf138ea0a00416e27b019074bcda1bc1a158d52",
        license="LGPL-2.1",
        role="Python bindings for SOFA",
        disposition="selected; independently installed with matching Python ABI",
        verification="remote HEAD, license, and build requirements checked 2026-11-07",
    ),
    Upstream(
        name="SOFA_ENV",
        url="https://github.com/ScheiklP/sofa_env",
        revision="85bf7e05dd088b824794dda0046679df13b13e6e",
        license="MIT",
        role="First surgical task integration and Gymnasium conventions",
        disposition="selected for isolated simulator environment; no source copied",
        verification="source, setup.py, precision-cutting code, and license checked 2026-11-07",
    ),
    Upstream(
        name="NVIDIA Medical Physics Simulation",
        url="https://github.com/isaac-for-healthcare/i4h-physics-simulation",
        revision="86e2fd851e303d03043188ea7d56789e9577322a",
        license="Apache-2.0 repository; dependencies/assets require separate review",
        role="Possible future alternative physics backend",
        disposition="evaluated, not adopted",
        verification="remote HEAD, repository layout, and top-level license checked 2026-11-07",
    ),
    Upstream(
        name="DiSECt",
        url="https://github.com/NVlabs/DiSECt",
        revision="ff90165070335bb8033000373d2d20c6aac13edd",
        license="NVIDIA Source Code License (commercial implications unresolved)",
        role="Reference for differentiable force-dependent cutting",
        disposition="reference only; integration blocked on license and compatibility review",
        verification="remote HEAD checked 2026-11-07; detailed audit pending",
    ),
)
