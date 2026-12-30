import importlib.util
from pathlib import Path

import pytest


def load_simulator_module(name: str):
    path = Path(__file__).resolve().parents[1] / "simulator" / f"{name}.py"
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize(
    "mode,factor,contact_factor", [("centroid", 4, 1), ("midpoint", 8, 1), ("midpoint-skin", 8, 4)]
)
def test_probe_refinement_retains_orientation_volume_and_surface(
    mode, factor, contact_factor
) -> None:
    np = pytest.importorskip("numpy")
    mesh = load_simulator_module("probe_mesh")
    points = np.array([[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]])
    tetrahedra = np.array([[0, 1, 2, 3]])
    boundary = np.array([[1, 2, 3], [0, 3, 2], [0, 1, 3], [0, 2, 1]])
    refined, elements, fixed, contact = mesh.refine(points, tetrahedra, boundary, mode)
    np.testing.assert_array_equal(refined[: len(points)], points)
    determinant = mesh.determinants(refined, elements)
    assert len(elements) == factor
    assert determinant.min() > 0
    assert determinant.sum() == pytest.approx(1.0)
    assert len(contact) == contact_factor * len(boundary)
    if contact_factor == 1:
        np.testing.assert_array_equal(contact, boundary)
    else:
        face = refined[contact].reshape(4, 4, 3, 3)
        source = points[boundary]
        normal = np.cross(source[:, 1] - source[:, 0], source[:, 2] - source[:, 0])
        np.testing.assert_allclose(np.einsum("fijk,fk->fij", face - source[:, :1, None], normal), 0)
    assert set(mesh.support_nodes(points, boundary)) <= set(fixed)


def test_force_guard_changes_the_next_command_to_retraction() -> None:
    control = load_simulator_module("probe_control")
    policy = control.Indentation(0.005, 0.6, 0.025)
    prior = {"measurements": {"travel_mm": 0.1, "reaction_un": 16, "active_constraints": 1}}

    def step(direction: int) -> dict:
        assert direction == -1
        return {"measurements": {"travel_mm": 0.075, "reaction_un": 11, "active_constraints": 1}}

    report = policy.advance(prior, step)["indentation"]
    assert report["phase"] == "return"
    assert report["reason"] == "force limit exceeded"
    assert report["held"] is None
