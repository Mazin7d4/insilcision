"""Run a force reference control and reproducible native CA1 contact cycles."""

import argparse
import hashlib
import json
from pathlib import Path
from time import perf_counter

import numpy as np
import Sofa.Simulation
from ca1_fem import YOUNG_PA
from probe import (
    CONTACT_DISTANCE,
    DT,
    RADIUS,
    ProbeSession,
    baseline,
    make_contact_root,
    nearest_on_surface,
    probe_reaction,
)

REFERENCE_LOAD_N = 3e-6


def force_reference(dt: float) -> dict:
    root, solver = make_contact_root(dt)
    floor = root.addChild("fixed_plane")
    points = [[-0.003, 0, -0.003], [0.003, 0, -0.003], [0, 0, 0.004]]
    floor.addObject("TriangleSetTopologyContainer", position=points, triangles=[[0, 1, 2]])
    floor.addObject("MechanicalObject", template="Vec3d", position=points)
    floor.addObject("TriangleCollisionModel", simulated=False, moving=False, group=1)
    sphere = root.addChild("loaded_sphere")
    sphere.addObject("EulerImplicitSolver")
    sphere.addObject("SparseLDLSolver", template="CompressedRowSparseMatrixd")
    start = [[0, -RADIUS - CONTACT_DISTANCE, 0]]
    dofs = sphere.addObject("MechanicalObject", template="Vec3d", position=start)
    sphere.addObject("UniformMass", totalMass=5e-7)
    sphere.addObject("SphereCollisionModel", radius=RADIUS, group=2)
    sphere.addObject("LinearSolverConstraintCorrection")
    sphere.addObject("ConstantForceField", indices=[0], totalForce=[0, REFERENCE_LOAD_N, 0])
    Sofa.Simulation.init(root)
    try:
        for _ in range(10):
            Sofa.Simulation.animate(root, dt)
        force, count = probe_reaction(solver, dofs, dt)
        _, distance = nearest_on_surface(dofs.position.array()[0], np.array([points]))
        gap = distance - RADIUS
        if not np.allclose(force, [0, -REFERENCE_LOAD_N, 0], rtol=0.01, atol=1e-9):
            raise RuntimeError(
                f"The probe reading did not balance the known reference load: {force}"
            )
        if not np.isclose(gap, CONTACT_DISTANCE, rtol=1e-5, atol=1e-9):
            raise RuntimeError(
                f"The reference tip-surface gap did not match the solver margin: {gap}"
            )
        return {
            "known_load_un": REFERENCE_LOAD_N * 1e6,
            "measured_reaction_un": (force * 1e6).tolist(),
            "active_constraints": count,
            "measured_gap_um": gap * 1e6,
            "time_step_s": dt,
        }
    finally:
        Sofa.Simulation.unload(root)


def cycle(source: Path, dt: float, young_pa: float) -> tuple[dict, list[dict], dict]:
    session = ProbeSession(source, dt, young_pa)
    measurements = []
    durations = []
    try:
        session.reset()
        for phase, direction, count in baseline(dt):
            for _ in range(count):
                started = perf_counter()
                state = session.step(direction)
                durations.append(perf_counter() - started)
                vertices = np.asarray(state["vertices_mm"], dtype="<f8")
                measurements.append(
                    {
                        "phase": phase,
                        "action": direction,
                        "frame": state["frame"],
                        "time_s": state["simulated_time_s"],
                        "center_mm": state["center_mm"],
                        "surface_sha256": hashlib.sha256(vertices.tobytes()).hexdigest(),
                        **state["measurements"],
                    }
                )
        first_touch = next((row for row in measurements if row["active_constraints"]), None)
        held = [row for row in measurements if row["phase"] == "hold"][-1]
        released = measurements[-1]
        if (
            first_touch is None
            or held["reaction_un"] <= 0
            or held["maximum_surface_displacement_um"] <= 1.0
            or released["reaction_un"] != 0
            or released["maximum_surface_displacement_um"]
            >= held["maximum_surface_displacement_um"]
            or any(row["reaction_un"] != 0 for row in measurements if row["phase"] == "clear")
        ):
            raise RuntimeError(
                f"Contact cycle did not establish clear approach, loading and release: "
                f"first={first_touch}, hold={held}, release={released}"
            )
        summary = {
            "first_contact_frame": first_touch["frame"],
            "first_contact_travel_mm": first_touch["travel_mm"],
            "hold": held,
            "release": released,
            "minimum_jacobian_ratio": min(row["minimum_jacobian_ratio"] for row in measurements),
            "max_solver_residual_m": max(row["solver_residual_m"] for row in measurements),
            "median_wall_step_ms": float(np.median(durations) * 1000),
            "p95_wall_step_ms": float(np.percentile(durations, 95) * 1000),
        }
        return session.config, measurements, summary
    finally:
        session.close()


def experiment(source: Path, output: Path, dt: float, repeats: int, young_pa: float) -> None:
    force_control = force_reference(dt)
    config, trace, summary = cycle(source, dt, young_pa)
    output.mkdir(parents=True)
    (output / "trace.jsonl").write_text(
        "".join(json.dumps(row, allow_nan=False) + "\n" for row in trace), encoding="utf-8"
    )
    for _ in range(repeats - 1):
        other_config, other_trace, _ = cycle(source, dt, young_pa)
        if other_config != config or other_trace != trace:
            raise RuntimeError("Repeated SOFA probe traces differ.")
    report = {
        "config": config,
        "force_reference": force_control,
        "identical_runs": repeats,
        "measured_steps": len(trace),
        "summary": summary,
    }
    (output / "result.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("volume", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--dt", type=float, choices=(DT, DT / 2), default=DT)
    parser.add_argument("--repeats", type=int, choices=(1, 2), default=2)
    parser.add_argument("--young-pa", type=float, default=YOUNG_PA)
    args = parser.parse_args()
    experiment(args.volume, args.output, args.dt, args.repeats, args.young_pa)
