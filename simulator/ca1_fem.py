"""Run a bounded, uncalibrated SOFA load/hold/release test on an atlas-derived ROI."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import Sofa.Core
import Sofa.Simulation
import SofaRuntime

DT = 0.005
LOAD_N = 1e-6
YOUNG_PA = 1500.0
POISSON = 0.40
DENSITY = 1000.0
PLUGINS = (
    "Sofa.Component.AnimationLoop",
    "Sofa.Component.Constraint.Projective",
    "Sofa.Component.LinearSolver.Direct",
    "Sofa.Component.Mass",
    "Sofa.Component.MechanicalLoad",
    "Sofa.Component.ODESolver.Backward",
    "Sofa.Component.SolidMechanics.FEM.Elastic",
    "Sofa.Component.StateContainer",
    "Sofa.Component.Topology.Container.Dynamic",
)


def phases():
    yield from (("zero", 0.0) for _ in range(5))
    yield from (("ramp", LOAD_N * step / 20) for step in range(1, 21))
    yield from (("hold", LOAD_N) for _ in range(30))
    yield from (("release", 0.0) for _ in range(45))


def run(source: Path, output: Path) -> None:
    with np.load(source, allow_pickle=False) as volume:
        points = volume["points_mm"] / 1000.0
        tetrahedra = volume["tetrahedra"]
        boundary = volume["boundary"]
        metadata = json.loads(volume["metadata"].item())
    if metadata["schema"] != 1 or metadata["label_id"] != 382 or metadata["hemisphere"] != "left":
        raise ValueError("Expected the checked left Field CA1 scaffold.")
    rest_edges = points[tetrahedra[:, 1:]] - points[tetrahedra[:, :1]]
    rest_determinants = np.linalg.det(rest_edges)
    if not np.isfinite(points).all() or np.any(rest_determinants <= 0):
        raise ValueError("Expected finite geometry with positively oriented rest tetrahedra.")
    surface = np.unique(boundary)
    low, high = np.quantile(points[surface, 0], [0.12, 0.94])
    support = surface[points[surface, 0] <= low]
    loaded = surface[points[surface, 0] >= high]

    for plugin in PLUGINS:
        SofaRuntime.importPlugin(plugin)
    root = Sofa.Core.Node("left_ca1_load_test")
    root.dt.value = DT
    root.gravity.value = [0, 0, 0]
    root.addObject("DefaultAnimationLoop")
    roi = root.addChild("atlas_scaffold")
    roi.addObject("EulerImplicitSolver", rayleighMass=4.0, rayleighStiffness=0.007)
    roi.addObject("SparseLDLSolver", template="CompressedRowSparseMatrixd")
    roi.addObject("TetrahedronSetTopologyContainer", tetrahedra=tetrahedra.tolist())
    mechanics = roi.addObject("MechanicalObject", template="Vec3d", position=points.tolist())
    mass = roi.addObject("DiagonalMass", massDensity=DENSITY)
    roi.addObject(
        "TetrahedronFEMForceField", method="large", youngModulus=YOUNG_PA, poissonRatio=POISSON
    )
    roi.addObject("FixedProjectiveConstraint", indices=support.tolist())
    force = roi.addObject("ConstantForceField", indices=loaded.tolist(), totalForce=[0, 0, 0])

    output.mkdir(parents=True)
    Sofa.Simulation.init(root)
    rows = []
    held_positions = None
    try:
        mass_kg = float(mass.totalMass.value)
        expected_mass_kg = metadata["volume_mm3"] * 1e-9 * DENSITY
        if not np.isclose(mass_kg, expected_mass_kg, rtol=1e-7, atol=1e-12):
            raise RuntimeError(f"SOFA mass {mass_kg} kg disagrees with the scaffold volume.")
        for step, (phase, applied_n) in enumerate(phases(), 1):
            force.totalForce.value = [applied_n, 0, 0]
            Sofa.Simulation.animate(root, DT)
            nodal_force = np.asarray(force.forces.value, dtype=float)
            if nodal_force.shape != (len(loaded), 3) or not np.allclose(
                nodal_force.sum(axis=0), [applied_n, 0, 0], rtol=1e-8, atol=1e-13
            ):
                raise RuntimeError("The SOFA force field does not match the commanded total load.")
            deformed = mechanics.position.array()
            displacement = deformed - points
            edges = deformed[tetrahedra[:, 1:]] - deformed[tetrahedra[:, :1]]
            minimum_ratio = float((np.linalg.det(edges) / rest_determinants).min())
            maximum_mm = float(np.linalg.norm(displacement, axis=1).max() * 1000)
            fixed_mm = float(np.linalg.norm(displacement[support], axis=1).max() * 1000)
            if not np.isfinite(deformed).all() or minimum_ratio <= 0 or fixed_mm > 1e-6:
                raise RuntimeError(
                    "SOFA load test returned non-finite, inverted or unanchored state."
                )
            rows.append(
                {
                    "step": step,
                    "time_s": float(root.getTime()),
                    "phase": phase,
                    "load_n": applied_n,
                    "maximum_displacement_mm": maximum_mm,
                    "mean_loaded_ap_displacement_mm": float(displacement[loaded, 0].mean() * 1000),
                    "maximum_fixed_displacement_mm": fixed_mm,
                    "minimum_jacobian_ratio": minimum_ratio,
                }
            )
            if phase == "hold":
                held_positions = deformed.copy()
        released_positions = mechanics.position.array().copy()
    finally:
        Sofa.Simulation.unload(root)
    zero = max(frame["maximum_displacement_mm"] for frame in rows if frame["phase"] == "zero")
    hold = next(frame for frame in reversed(rows) if frame["phase"] == "hold")
    if zero > 1e-5 or hold["mean_loaded_ap_displacement_mm"] <= 1e-4:
        raise RuntimeError("The unloaded control or measured response failed the acceptance check.")
    if rows[-1]["maximum_displacement_mm"] >= hold["maximum_displacement_mm"]:
        raise RuntimeError("The release did not reduce the displacement.")

    report = {
        "scaffold": metadata,
        "scaffold_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "model": "homogeneous corotational elastic tetrahedra, uncalibrated",
        "assumptions": {
            "young_modulus_pa": YOUNG_PA,
            "poisson_ratio": POISSON,
            "density_kg_m3": DENSITY,
            "duration_step_s": DT,
            "force_direction": "positive AP, uniformly distributed over the loaded vertices",
            "constraint": "fixed surface nodes at the low-AP end",
        },
        "steps": len(rows),
        "measured_mass_kg": mass_kg,
        "loaded_nodes": len(loaded),
        "fixed_nodes": len(support),
        "zero_load_maximum_displacement_mm": zero,
        "hold": hold,
        "release": rows[-1],
        "trace": rows,
    }
    (output / "result.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    np.savez_compressed(
        output / "held-state.npz",
        rest_mm=points * 1000,
        held_mm=held_positions * 1000,
        released_mm=released_positions * 1000,
        boundary=boundary,
        supported_indices=support,
        loaded_indices=loaded,
    )
    studio = {
        "source_manifest_sha256": metadata["source_manifest_sha256"],
        "rest_mm": (points * 1000).tolist(),
        "held_mm": (held_positions * 1000).tolist(),
        "released_mm": (released_positions * 1000).tolist(),
        "boundary": boundary.tolist(),
        "rest_displacement_mm": zero,
        "held_displacement_mm": hold["maximum_displacement_mm"],
        "released_displacement_mm": rows[-1]["maximum_displacement_mm"],
        "fixed": support.tolist(),
        "loaded": loaded.tolist(),
        "load_micro_newtons": LOAD_N * 1e6,
        "young_modulus_pa": YOUNG_PA,
        "spacing_mm": metadata["spacing_mm"],
        "point_count": len(points),
        "tetrahedra": len(tetrahedra),
    }
    pending = output / "studio.json.part"
    pending.write_text(json.dumps(studio, separators=(",", ":")), encoding="utf-8")
    pending.replace(output / "studio.json")
    print(json.dumps({key: value for key, value in report.items() if key != "trace"}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("volume", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    run(args.volume, args.output)
