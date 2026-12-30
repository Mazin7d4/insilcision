"""A bounded virtual sphere probing the Allen-derived CA1 scaffold in SOFA."""

import hashlib
import json
import re
from pathlib import Path

import numpy as np
import Sofa.Core
import Sofa.Simulation
import SofaRuntime
from ca1_fem import DENSITY, PLUGINS, POISSON, YOUNG_PA

DT = 0.005
RADIUS = 0.0003
CONTACT_DISTANCE = 0.000015
CLEARANCE_TRAVEL = 0.0004
MAX_TRAVEL = 0.0006
SPEED = 0.005
MIN_FORCE = 1e-12
PROBE_PLUGINS = (
    *PLUGINS,
    "Sofa.Component.Collision.Detection.Algorithm",
    "Sofa.Component.Collision.Detection.Intersection",
    "Sofa.Component.Collision.Geometry",
    "Sofa.Component.Collision.Response.Contact",
    "Sofa.Component.Constraint.Lagrangian.Solver",
    "Sofa.Component.Constraint.Lagrangian.Correction",
    "Sofa.Component.Constraint.Lagrangian.Model",
    "Sofa.Component.Mapping.Linear",
)
JACOBIAN_ROW = re.compile(
    r"Constraint ID\s*:\s*(\d+)\s+dof ID\s*:\s*(\d+)\s+value\s*:\s*([^\r\n]+)"
)


def make_contact_root(dt: float):
    for plugin in PROBE_PLUGINS:
        SofaRuntime.importPlugin(plugin)
    root = Sofa.Core.Node("ca1_probe")
    root.dt.value = dt
    root.gravity.value = [0, 0, 0]
    root.addObject("FreeMotionAnimationLoop")
    solver = root.addObject(
        "GenericConstraintSolver",
        maxIterations=125,
        tolerance=1e-10,
        computeConstraintForces=True,
    )
    root.addObject("CollisionPipeline")
    root.addObject("BruteForceBroadPhase")
    root.addObject("BVHNarrowPhase")
    root.addObject(
        "LocalMinDistance", alarmDistance=0.0002, contactDistance=CONTACT_DISTANCE, angleCone=0.0
    )
    root.addObject(
        "DefaultContactManager", response="FrictionContactConstraint", responseParams="mu=0"
    )
    return root, solver


def probe_reaction(solver, dofs, dt: float) -> tuple[np.ndarray, int]:
    """Convert the pinned solver's impulses to mean force during the step."""
    multipliers = np.asarray(solver.constraintForces.value, dtype=float) / dt
    if not np.isfinite(multipliers).all() or np.any(multipliers < -MIN_FORCE):
        raise RuntimeError("SOFA returned an invalid unilateral contact multiplier.")
    active = set(np.flatnonzero(multipliers > MIN_FORCE).tolist())
    if not active:
        return np.zeros(3), 0
    rows = JACOBIAN_ROW.findall(dofs.findData("constraint").getValueString())
    directions = {}
    for identifier, dof, values in rows:
        index = int(identifier)
        if index not in active:
            continue
        normal = np.asarray(values.split(), dtype=float)
        if (
            int(dof) != 0
            or index in directions
            or normal.shape != (3,)
            or not np.isfinite(normal).all()
            or abs(np.linalg.norm(normal) - 1) > 1e-5
        ):
            raise RuntimeError("The active contact must have one unit row on the spherical probe.")
        directions[index] = normal
    if directions.keys() != active:
        raise RuntimeError("A solved constraint could not be attributed to the virtual probe.")
    reaction = sum((multipliers[i] * directions[i] for i in sorted(active)), np.zeros(3))
    return reaction, len(active)


def nearest_on_surface(center: np.ndarray, triangles: np.ndarray) -> tuple[np.ndarray, float]:
    """Return the nearest point on a triangle surface and its Euclidean distance in metres."""
    a, b, c = triangles.transpose(1, 0, 2)
    edges = (b - a, c - b, a - c)
    normal = np.cross(edges[0], c - a)
    norm2 = np.einsum("ij,ij->i", normal, normal)
    if np.any(norm2 <= 0) or not np.isfinite(norm2).all():
        raise RuntimeError("Probe boundary contains a degenerate triangle.")
    projection = center - (np.einsum("ij,ij->i", center - a, normal) / norm2)[:, None] * normal
    inside = np.ones(len(a), dtype=bool)
    candidates = []
    for start, edge in zip((a, b, c), edges, strict=True):
        inside &= np.einsum("ij,ij->i", np.cross(edge, projection - start), normal) >= 0
        ratio = np.einsum("ij,ij->i", center - start, edge) / np.einsum("ij,ij->i", edge, edge)
        candidates.append(start + np.clip(ratio, 0, 1)[:, None] * edge)
    positions = np.concatenate([projection[inside], *candidates])
    squared = np.einsum("ij,ij->i", positions - center, positions - center)
    best = squared.argmin()
    return positions[best], float(np.sqrt(squared[best]))


def baseline(dt: float = DT) -> tuple[tuple[str, int, int], ...]:
    def steps(seconds: float) -> int:
        return round(seconds / dt)

    return (
        ("clear", 0, steps(0.02)),
        ("approach", 1, steps(MAX_TRAVEL / SPEED)),
        ("hold", 0, steps(0.16)),
        ("retract", -1, steps(MAX_TRAVEL / SPEED)),
        ("release", 0, steps(0.40)),
    )


class ProbeSession:
    def __init__(self, source: Path, dt: float = DT, young_pa: float = YOUNG_PA) -> None:
        if not np.isfinite(young_pa) or young_pa <= 0:
            raise ValueError("Young's modulus must be finite and positive.")
        self.source = source
        self.dt = dt
        self.root = None
        with np.load(source, allow_pickle=False) as volume:
            self.points = volume["points_mm"] / 1000
            self.tetrahedra = volume["tetrahedra"]
            boundary = volume["boundary"]
            self.metadata = json.loads(volume["metadata"].item())
        if (
            self.metadata["schema"] != 1
            or self.metadata["label_id"] != 382
            or self.metadata["hemisphere"] != "left"
        ):
            raise ValueError("The probe requires a verified left Field CA1 scaffold.")
        self.boundary = boundary
        self.boundary_nodes, indices = np.unique(boundary, return_inverse=True)
        self.faces = indices.reshape(-1, 3)
        self.rest_j = self.jacobians(self.points)
        if not np.isfinite(self.points).all() or np.any(self.rest_j <= 0):
            raise ValueError("The probe scaffold must have finite, positively oriented tetrahedra.")
        y = self.points[self.boundary_nodes, 1]
        self.fixed = self.boundary_nodes[y >= np.quantile(y, 0.87)]
        self.home = self.home_position()
        self.config = {
            "schema": 1,
            "scaffold_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
            "scaffold": self.metadata,
            "sofa_release": "24.06.00",
            "time_step_s": dt,
            "radius_mm": RADIUS * 1000,
            "contact_distance_um": CONTACT_DISTANCE * 1e6,
            "clearance_travel_mm": CLEARANCE_TRAVEL * 1000,
            "travel_limit_mm": MAX_TRAVEL * 1000,
            "speed_mm_s": SPEED * 1000,
            "probe_axis": "positive dorsal-to-ventral",
            "home_mm": (self.home * 1000).tolist(),
            "support": "fixed ventral surface nodes at or beyond the 87th DV percentile",
            "young_modulus_pa": young_pa,
            "poisson_ratio": POISSON,
            "density_kg_m3": DENSITY,
            "rayleigh_mass": 35.0,
            "rayleigh_stiffness": 0.024,
            "contact_model": "SOFA frictionless unilateral constraint",
            "reaction_method": "probe Jacobian transpose times constraint impulse divided by dt",
        }

    def jacobians(self, points: np.ndarray) -> np.ndarray:
        return np.linalg.det(points[self.tetrahedra[:, 1:]] - points[self.tetrahedra[:, :1]])

    def home_position(self) -> np.ndarray:
        surface = self.points[self.boundary]
        target = np.array([0.0076125, 0.0, 0.0027375])
        low = self.points[:, 1].min() - RADIUS - CLEARANCE_TRAVEL
        high = low + 0.003
        for y in np.linspace(low, high, 121):
            target[1] = y
            if nearest_on_surface(target, surface)[1] <= RADIUS + CONTACT_DISTANCE:
                high = y
                low = y - 0.000025
                break
        else:
            raise ValueError("The chosen probe axis misses the scaffold.")
        for _ in range(18):
            target[1] = (low + high) / 2
            if nearest_on_surface(target, surface)[1] <= RADIUS + CONTACT_DISTANCE:
                high = target[1]
            else:
                low = target[1]
        target[1] = high - CLEARANCE_TRAVEL
        return target

    def reset(self) -> dict:
        self.close()
        root, self.solver = make_contact_root(self.dt)
        self.root = root
        tissue = root.addChild("atlas_scaffold")
        tissue.addObject(
            "EulerImplicitSolver",
            rayleighMass=self.config["rayleigh_mass"],
            rayleighStiffness=self.config["rayleigh_stiffness"],
        )
        tissue.addObject("SparseLDLSolver", template="CompressedRowSparseMatrixd")
        tissue.addObject("TetrahedronSetTopologyContainer", tetrahedra=self.tetrahedra.tolist())
        self.tissue = tissue.addObject(
            "MechanicalObject", name="dofs", template="Vec3d", position=self.points.tolist()
        )
        mass = tissue.addObject("DiagonalMass", massDensity=DENSITY)
        tissue.addObject(
            "TetrahedronFEMForceField",
            method="large",
            youngModulus=self.config["young_modulus_pa"],
            poissonRatio=POISSON,
        )
        tissue.addObject("FixedProjectiveConstraint", indices=self.fixed.tolist())
        tissue.addObject("LinearSolverConstraintCorrection")
        skin = tissue.addChild("skin")
        skin.addObject(
            "TriangleSetTopologyContainer",
            triangles=self.boundary.tolist(),
            position=self.points.tolist(),
        )
        skin.addObject("MechanicalObject", template="Vec3d")
        skin.addObject("TriangleCollisionModel", group=1)
        skin.addObject("LineCollisionModel", group=1)
        skin.addObject("PointCollisionModel", group=1)
        skin.addObject("IdentityMapping")

        probe = root.addChild("probe")
        self.tip = probe.addObject(
            "MechanicalObject", name="tip", template="Vec3d", position=[self.home.tolist()]
        )
        probe.addObject(
            "SphereCollisionModel", radius=RADIUS, simulated=False, moving=True, group=2
        )
        self.travel = 0.0
        self.frame = 0
        self.peak_um = 0.0
        self.peak_force_un = 0.0
        Sofa.Simulation.init(root)
        expected_mass = self.metadata["volume_mm3"] * 1e-9 * DENSITY
        if not np.isclose(mass.totalMass.value, expected_mass, rtol=1e-7, atol=1e-12):
            raise RuntimeError("SOFA mass does not agree with the verified scaffold volume.")
        return self.state()

    def step(self, direction: int) -> dict:
        if type(direction) is not int or direction not in (-1, 0, 1):
            raise ValueError("The probe command must be -1 (retract), 0 (hold), or 1 (approach).")
        if self.root is None:
            raise RuntimeError("Reset the probe before stepping.")
        self.travel = float(np.clip(self.travel + direction * SPEED * self.dt, 0, MAX_TRAVEL))
        position = self.home.copy()
        position[1] += self.travel
        self.tip.position.value = [position.tolist()]
        Sofa.Simulation.animate(self.root, self.dt)
        self.frame += 1
        return dict(self.state(), command=direction)

    def state(self) -> dict:
        current = self.tissue.position.array()
        center = self.tip.position.array()[0]
        j_min = float((self.jacobians(current) / self.rest_j).min())
        residual = float(self.solver.currentError.value)
        maximum_fixed_um = float(
            np.linalg.norm(current[self.fixed] - self.points[self.fixed], axis=1).max() * 1e6
        )
        if (
            not np.isfinite(current).all()
            or not np.isfinite(center).all()
            or not np.isfinite([j_min, residual]).all()
            or j_min <= 0
            or maximum_fixed_um > 0.001
        ):
            raise RuntimeError("SOFA returned inverted, non-finite or unanchored tissue.")
        nearest, distance = nearest_on_surface(center, current[self.boundary])
        reaction, active = probe_reaction(self.solver, self.tip, self.dt)
        magnitude = float(np.linalg.norm(reaction) * 1e6)
        surface = current[self.boundary_nodes]
        surf_displacement = np.linalg.norm(surface - self.points[self.boundary_nodes], axis=1) * 1e6
        maximum_um = float(surf_displacement.max())
        self.peak_um = max(self.peak_um, maximum_um)
        self.peak_force_un = max(self.peak_force_un, magnitude)
        return {
            "frame": self.frame,
            "simulated_time_s": round(self.root.getTime(), 9),
            "center_mm": (center * 1000).tolist(),
            "nearest_mm": (nearest * 1000).tolist(),
            "vertices_mm": (surface * 1000).tolist(),
            "measurements": {
                "travel_mm": self.travel * 1000,
                "gap_um": (distance - RADIUS) * 1e6,
                "reaction_un": magnitude,
                "reaction_vector_un": (reaction * 1e6).tolist(),
                "active_constraints": active,
                "maximum_surface_displacement_um": maximum_um,
                "peak_surface_displacement_um": self.peak_um,
                "peak_reaction_un": self.peak_force_un,
                "minimum_jacobian_ratio": j_min,
                "maximum_fixed_displacement_um": maximum_fixed_um,
                "solver_residual_m": residual,
            },
        }

    def scene(self) -> dict:
        return {
            "config": self.config,
            "faces": self.faces.tolist(),
            "rest_mm": (self.points[self.boundary_nodes] * 1000).tolist(),
            "support": np.searchsorted(self.boundary_nodes, self.fixed).tolist(),
            "baseline": baseline(self.dt),
        }

    def close(self) -> None:
        if self.root is not None:
            Sofa.Simulation.unload(self.root)
            self.root = None
