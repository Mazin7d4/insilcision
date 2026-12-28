import importlib

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("skimage")
mesh = importlib.import_module("insilcision.ccf_mesh")
volume = importlib.import_module("insilcision.ccf_volume")


def test_adjacent_voxel_cells_have_conforming_positive_tetrahedra() -> None:
    spacing = 0.15
    points, tetrahedra, boundary = volume.voxel_tetrahedra(
        np.array([[0, 0, 0], [1, 0, 0]]), spacing
    )
    volumes = np.linalg.det(points[tetrahedra[:, 1:]] - points[tetrahedra[:, :1]]) / 6
    assert len(tetrahedra) == 12
    assert len(boundary) == 20
    assert np.all(volumes > 0)
    assert volumes.sum() == pytest.approx(2 * spacing**3)


def test_sampled_surface_preserves_the_annotation_origin_and_spacing() -> None:
    mask = np.zeros((6, 7, 8), dtype=bool)
    mask[1:4, 2:5, 3:7] = True
    _, _, geometry = mesh.surface(mask, stride=2)
    np.testing.assert_allclose(
        geometry["bounds_mm"], [[0.025, 0.075, 0.125], [0.175, 0.225, 0.325]]
    )
    assert geometry["connected_components"] == 1
    assert geometry["boundary_edges"] == 0
    assert geometry["nonmanifold_edges"] == 0
