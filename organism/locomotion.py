"""A pinned CPU MuJoCo/FlyGym walking experiment in millimetre coordinates."""

import base64
import hashlib
import math
import sys
from importlib.metadata import version
from pathlib import Path

import flygym
import flygym_demo.complex_terrain as examples
import mujoco as mj
import numpy as np
from flygym import Simulation
from flygym.anatomy import ContactBodiesPreset
from flygym.compose import FlatGroundWorld
from flygym.utils.math import Rotation3D
from gait import LEGS, Gait

DT = 0.0001
SUBSTEPS = 100
FRAME_S = DT * SUBSTEPS
FRAME_LIMIT = 300
SEED = 0
DRIVES = {
    "walk": (1.0, 1.0),
    "slow": (0.65, 0.65),
    "left-drive": (1.2, 0.4),
    "right-drive": (0.4, 1.2),
}
REFERENCE = (("left-drive", 100), ("right-drive", 100))


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def encode(array, dtype):
    return base64.b64encode(np.asarray(array, dtype=dtype).tobytes()).decode("ascii")


class FlyExperiment:
    def __init__(self, asset=None):
        fly = examples.make_locomotion_fly(name="fly", colorize=True)
        world = FlatGroundWorld()
        world.add_fly(
            fly,
            [0, 0, 0.8],
            Rotation3D("quat", [1, 0, 0, 0]),
            bodysegs_with_ground_contact=ContactBodiesPreset.TIBIA_TARSUS_ONLY,
            add_ground_contact_sensors=False,
        )
        self.sim = Simulation(world, timestep=DT)
        self.model = self.sim.mj_model
        self.data = self.sim.mj_data
        self.display = mj.MjData(self.model)
        self.pose_steps = examples.PreprogrammedSteps()
        self.dofs = fly.get_actuated_jointdofs_order("position")
        self.controller = examples.HybridTurningController(
            timestep=DT,
            preprogrammed_steps=self.pose_steps,
            output_dof_order=self.dofs,
        )
        self.thorax = self.model.body("fly/c_thorax").id
        self.floor = self.model.geom("ground_plane").id
        self.geoms = [
            i for i in range(self.model.ngeom) if self.model.geom_type[i] == mj.mjtGeom.mjGEOM_MESH
        ]
        self.foot_geoms = {}
        for index in self.geoms:
            name = self.model.geom(index).name.split("/")[-1]
            leg, _, segment = name.partition("_")
            if leg.upper() in LEGS and segment.startswith("tarsus"):
                self.foot_geoms[index] = LEGS.index(leg.upper())
        self.force = np.zeros(6)
        self.drives = {name: np.array(values) for name, values in DRIVES.items()}
        data_root = Path(examples.__file__).parent / "assets/single_steps_untethered.pkl"
        self.asset = self.model_geometry() if asset is None else asset
        self.config = {
            "schema": 1,
            "model": "NeuroMechFly v2 / simplified micro-CT meshes",
            "controller": "FlyGym hybrid turning controller",
            "flygym": version("flygym"),
            "mujoco": mj.__version__,
            "python": sys.version.split()[0],
            "model_package": flygym.__name__,
            "compiled_model_sha256": self.compiled_model_hash(),
            "stepping_reference_sha256": sha256(data_root.read_bytes()),
            "timestep_s": DT,
            "sample_s": FRAME_S,
            "warmup_s": 0.05,
            "seed": SEED,
            "frame_limit": FRAME_LIMIT,
            "drive": DRIVES,
            "reference": REFERENCE,
            "legs": LEGS,
            "units": {"position": "mm", "time": "s", "angle": "deg"},
            "axes": "right-handed MuJoCo world, Z up",
        }

    def compiled_model_hash(self):
        binary = np.empty(mj.mj_sizeModel(self.model), dtype=np.uint8)
        mj.mj_saveModel(self.model, None, binary)
        return sha256(binary.tobytes())

    def model_geometry(self):
        model = self.model
        parts = []
        for index in self.geoms:
            mesh = model.geom_dataid[index]
            vertex = model.mesh_vertadr[mesh]
            face = model.mesh_faceadr[mesh]
            material = model.geom_matid[index]
            color = model.mat_rgba[material].copy() if material >= 0 else model.geom_rgba[index]
            if material >= 0:
                texture = model.mat_texid[material, mj.mjtTextureRole.mjTEXROLE_RGB]
                if texture >= 0 and model.tex_nchannel[texture] >= 3:
                    start = model.tex_adr[texture]
                    size = model.tex_height[texture] * model.tex_width[texture]
                    width = model.tex_nchannel[texture]
                    pixels = model.tex_data[start : start + size * width].reshape(-1, width)
                    color[:3] *= pixels[:, :3].mean(axis=0) / 255
            name = model.geom(index).name.rsplit("/", 1)[-1]
            parts.append(
                {
                    "name": name,
                    "rgba": color.tolist(),
                    "positions": encode(
                        model.mesh_vert[vertex : vertex + model.mesh_vertnum[mesh]], "<f4"
                    ),
                    "triangles": encode(
                        model.mesh_face[face : face + model.mesh_facenum[mesh]], "<u4"
                    ),
                }
            )
        return {"parts": parts, "vertices": int(model.nmeshvert), "triangles": int(model.nmeshface)}

    def contacts(self, sample_positions=True):
        stance = [False] * len(LEGS)
        points = [None] * len(LEGS)
        peak = [0.0] * len(LEGS)
        for index in range(self.data.ncon):
            contact = self.data.contact[index]
            a, b = contact.geom
            if a != self.floor and b != self.floor:
                continue
            leg = self.foot_geoms.get(b if a == self.floor else a)
            if leg is None or contact.efc_address < 0 or (not sample_positions and stance[leg]):
                continue
            mj.mj_contactForce(self.model, self.data, index, self.force)
            if self.force[0] > peak[leg]:
                stance[leg] = True
                peak[leg] = self.force[0]
                if sample_positions:
                    points[leg] = contact.pos.tolist()
        return stance, points

    def reset(self):
        self.sim.reset()
        self.controller.reset(seed=SEED)
        initial = examples.LocomotionAction(
            joint_angles=self.pose_steps.default_pose_by_dof_order(self.dofs),
            adhesion_onoff=np.ones(len(LEGS), dtype=bool),
        )
        examples.apply_locomotion_action(self.sim, "fly", initial)
        self.sim.warmup()
        self.time_origin = self.data.time
        self.frame = 0
        self.position = self.data.qpos[:3].copy()
        self.origin = self.position.copy()
        self.distance = self.turn = self.speed = 0.0
        self.yaw = self.heading()
        stance, self.points = self.contacts()
        self.gait = Gait(stance)
        return self.state()

    def heading(self):
        w, x, y, z = self.data.qpos[3:7]
        return math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))

    def advance(self, command):
        if command not in self.drives:
            raise ValueError("Select one of the bounded locomotion drives.")
        if self.frame >= FRAME_LIMIT:
            raise ValueError("Trial finished. Reset to begin another run.")
        start = self.distance
        for substep in range(1, SUBSTEPS + 1):
            observation = examples.HybridControllerObservation.from_sim(self.sim, "fly")
            action = self.controller.step(self.drives[command], observation)
            examples.apply_locomotion_action(self.sim, "fly", action)
            self.sim.step()
            position = self.data.qpos[:3]
            self.distance += float(np.linalg.norm(position[:2] - self.position[:2]))
            self.position[:] = position
            stance, self.points = self.contacts(sample_positions=substep == SUBSTEPS)
            self.gait.observe((self.frame * SUBSTEPS + substep) * DT, stance)
        yaw = self.heading()
        self.turn += math.atan2(math.sin(yaw - self.yaw), math.cos(yaw - self.yaw))
        self.yaw = yaw
        self.frame += 1
        elapsed = self.data.time - self.time_origin
        if not math.isclose(elapsed, self.frame * FRAME_S, rel_tol=0, abs_tol=1e-9):
            raise RuntimeError("MuJoCo did not advance through the requested interval.")
        self.speed = (self.distance - start) / FRAME_S
        return dict(self.state(), command=command)

    def state(self):
        if not np.isfinite(self.data.qpos).all() or not np.isfinite(self.data.qvel).all():
            raise RuntimeError("MuJoCo returned a non-finite locomotion state.")
        self.display.qpos[:] = self.data.qpos
        mj.mj_kinematics(self.model, self.display)
        quaternion = np.empty(4)
        poses = []
        for index in self.geoms:
            mj.mju_mat2Quat(quaternion, self.display.geom_xmat[index])
            poses.append([*self.display.geom_xpos[index], *quaternion])
        return {
            "frame": self.frame,
            "time_s": round(self.data.time - self.time_origin, 6),
            "thorax_mm": self.display.xpos[self.thorax].tolist(),
            "poses": poses,
            "stance": self.gait.stance,
            "contacts_mm": self.points,
            "gait_ms": self.gait.periods_ms(),
            "distance_mm": self.distance,
            "displacement_mm": float(np.linalg.norm(self.position[:2] - self.origin[:2])),
            "speed_mm_s": self.speed,
            "heading_deg": math.degrees(self.turn),
            "dynamics_sha256": sha256(
                np.asarray([*self.data.qpos, *self.data.qvel], dtype="<f8").tobytes()
            ),
        }
