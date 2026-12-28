"""Read and control the pinned SOFA_ENV precision-cutting scene."""

import math
from typing import Any

import numpy as np
from sofa_env.base import RenderMode
from sofa_env.scenes.precision_cutting.precision_cutting_env import (
    ObservationType,
    PrecisionCuttingEnv,
)

CONFIG = {
    "schema": 1,
    "scene": "sofa_env/precision_cutting",
    "specimen": "synthetic spring-mesh sheet",
    "seed": 0,
    "time_step_s": 0.01,
    "steps_per_action": 5,
    "settle_steps": 50,
    "action_axes": ["x", "y", "z", "rx", "ry", "rz", "jaw"],
    "maximum_velocity": [20.0] * 7,
    "units": {"position": "mm", "angle": "deg", "time": "s", "quaternion": "xyzw"},
    "sofa": "24.06.00",
    "sofa_env": "85bf7e05dd088b824794dda0046679df13b13e6e",
    "sofa_win64_zip_sha256": "06c704106d68174ed290e9db218508847a8ba72295a9f5c4faabe83d2bd946b1",
}

# A simple, fixed approach, contact and withdrawal on the upstream default scene.
BASELINE = (
    (12, (1, 1, -1, 0, 0, 0, -1)),
    (9, (0, 1, -1, 0, 0, 0, -1)),
    (10, (0, 1, 0, 0, 0, 0, 1)),
    (10, (0, 1, 0, 0, 0, 0, -1)),
    (8, (0, 0, 1, 0, 0, 0, 1)),
)


def action_vector(values: object) -> np.ndarray:
    if not isinstance(values, (list, tuple)) or len(values) != len(CONFIG["action_axes"]):
        raise ValueError("Expected seven normalized action components.")
    if any(type(value) not in (int, float) or not -1 <= value <= 1 for value in values):
        raise ValueError("Action components must be finite numbers in [-1, 1].")
    return np.asarray(values, dtype=np.float32)


class PrecisionSession:
    def __init__(self) -> None:
        self.env = None
        self.frame = 0
        self.time_origin = 0.0
        self.initial_face_count = 0
        self.reference_path = []
        self.finished = False

    def reset(self) -> dict[str, Any]:
        # The upstream in-place reset does not rebuild topology after element removal.
        self.close()
        self.env = PrecisionCuttingEnv(
            render_mode=RenderMode.NONE,
            observation_type=ObservationType.STATE,
            randomize_scissors=False,
            cartesian_control=True,
            time_step=CONFIG["time_step_s"],
            frame_skip=CONFIG["steps_per_action"],
            settle_steps=CONFIG["settle_steps"],
            maximum_cartesian_velocity=np.asarray(CONFIG["maximum_velocity"]),
        )
        self.env.suppress_sofa_init_messages = False
        self.observation, _ = self.env.reset(seed=CONFIG["seed"])
        self.frame = 0
        self.finished = False
        self.time_origin = self.env._sofa_root_node.getTime()
        self.initial_face_count = len(self.env.cloth.cloth_topology.triangles.array())
        self.reference_path = self.env.cloth.get_points_on_cutting_path_centerline().tolist()
        return self.state()

    def step(self, action: object) -> dict[str, Any]:
        values = action_vector(action)
        if self.env is None or self.finished:
            raise RuntimeError("Reset the experiment before stepping.")
        self.observation, _, terminated, truncated, info = self.env.step(values)
        self.finished = bool(terminated or truncated)
        self.frame += 1
        state = self.state()
        state["action"] = values.tolist()
        state["unstable_deformation"] = bool(info["unstable_deformation"])
        return state

    def state(self) -> dict[str, Any]:
        if self.env is None:
            raise RuntimeError("Reset the experiment before observing it.")

        cloth = self.env.cloth
        scissors = self.env.scissors
        vertices = cloth.mechanical_object.position.array()
        triangles = cloth.cloth_topology.triangles.array()
        target = scissors.get_pose()
        shaft = scissors.get_physical_pose()
        jaw_tips = [
            node.MechanicalObject.position.array()[-1]
            for node in scissors.jaw_collision_carving_nodes.values()
        ]
        time_s = self.env._sofa_root_node.getTime() - self.time_origin
        jaw_angle = scissors.get_actual_angle()
        arrays = (vertices, self.observation, target, shaft, *jaw_tips)
        if not all(np.isfinite(array).all() for array in arrays) or not (
            math.isfinite(time_s) and math.isfinite(jaw_angle)
        ):
            raise RuntimeError("SOFA returned non-finite state.")
        if triangles.size and triangles.max() >= len(vertices):
            raise RuntimeError("SOFA returned an invalid primary surface index.")

        return {
            "frame": self.frame,
            "time_s": round(time_s, 9),
            "vertices": vertices.tolist(),
            "triangles": triangles.tolist(),
            "tool_pose": shaft.tolist(),
            "target_pose": target.tolist(),
            "jaw_tips": [tip.tolist() for tip in jaw_tips],
            "observation": self.observation.tolist(),
            "finished": self.finished,
            "measurements": {
                "vertices": len(vertices),
                "triangles": len(triangles),
                "removed_triangles": self.initial_face_count - len(triangles),
                "lowest_surface_z_mm": float(vertices[:, 2].min()) if len(vertices) else None,
                "jaw_angle_deg": float(jaw_angle),
                "tracking_error_mm": float(np.linalg.norm(target[:3] - shaft[:3])),
            },
        }

    def close(self) -> None:
        if self.env is not None:
            self.env.close()
            self.env = None
