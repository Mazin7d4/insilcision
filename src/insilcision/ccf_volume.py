"""Prepare a conforming tetrahedral scaffold from a sampled left Field CA1 mask."""

import argparse
import hashlib
import json
from itertools import permutations, product
from pathlib import Path

import numpy as np
from scipy import ndimage

from insilcision.ccf_mesh import surface_measurements

CA1 = 382
FACE_NEIGHBORS = ndimage.generate_binary_structure(3, 1)


def largest_component(mask: np.ndarray) -> tuple[np.ndarray, int]:
    components, count = ndimage.label(mask, structure=FACE_NEIGHBORS)
    if count == 0:
        raise ValueError("The sampled left Field CA1 mask is empty.")
    largest = np.bincount(components[components != 0]).argmax()
    return components == largest, count


def edge_contact(mask: np.ndarray) -> tuple[tuple, tuple] | None:
    for axis in range(3):
        remaining_axes = [i for i in range(3) if i != axis]
        slab = np.moveaxis(mask, axis, 0)
        a, b, c, d = slab[:, :-1, :-1], slab[:, 1:, :-1], slab[:, :-1, 1:], slab[:, 1:, 1:]
        for invalid, neighbors in (
            (a & d & ~(b | c), ((0, 0), (1, 1))),
            (b & c & ~(a | d), ((1, 0), (0, 1))),
        ):
            coordinates = np.argwhere(invalid)
            if coordinates.size:
                plane, u, v = coordinates[0].tolist()
                pair = []
                for du, dv in neighbors:
                    cell = [0, 0, 0]
                    cell[axis] = plane
                    cell[remaining_axes[0]] = u + du
                    cell[remaining_axes[1]] = v + dv
                    pair.append(tuple(cell))
                return tuple(pair)
    return None


def remove_edge_contacts(mask: np.ndarray) -> list[tuple]:
    removed = []
    limit = max(2, int(mask.sum()) // 100)
    contacts = edge_contact(mask)
    while contacts:
        if len(removed) == limit:
            raise ValueError("Scaffold edge cleanup exceeded 1% of the sampled component.")
        counts = ndimage.convolve(mask.astype(np.uint8), FACE_NEIGHBORS, mode="constant")
        chosen = min(contacts, key=lambda key: (counts[key], key))
        mask[chosen] = False
        removed.append(chosen)
        contacts = edge_contact(mask)
    return removed


def voxel_tetrahedra(centers: np.ndarray, spacing_mm: float) -> tuple[np.ndarray, ...]:
    offsets = np.array(list(product((0, 1), repeat=3)))
    corner_ids = {tuple(offset): i for i, offset in enumerate(offsets.tolist())}
    # A fixed long diagonal and identical local ordering make adjacent cubes conform.
    local = []
    for permutation in permutations(range(3)):
        axis_1, axis_2, _ = np.eye(3, dtype=int)[list(permutation)]
        local.append([0, corner_ids[tuple(axis_1)], corner_ids[tuple(axis_1 + axis_2)], 7])
    unique, connect = np.unique(
        (centers[:, None, :] + offsets[None, :, :]).reshape(-1, 3), axis=0, return_inverse=True
    )
    points_mm = (unique - 0.5) * spacing_mm
    tetrahedra = connect.reshape(-1, 8)[:, np.array(local)].reshape(-1, 4)
    edges = points_mm[tetrahedra[:, 1:]] - points_mm[tetrahedra[:, :1]]
    negative = np.linalg.det(edges) < 0
    tetrahedra[negative, :2] = tetrahedra[negative, :2][:, ::-1]

    face_order = np.array([[1, 2, 3], [0, 3, 2], [0, 1, 3], [0, 2, 1]])
    oriented = tetrahedra[:, face_order].reshape(-1, 3)
    _, face_indices, counts = np.unique(
        np.sort(oriented, axis=1), axis=0, return_index=True, return_counts=True
    )
    if np.any(counts > 2):
        raise ValueError("More than two tetrahedra share a face.")
    return points_mm, tetrahedra, oriented[face_indices[counts == 1]]


def build(atlas: Path, output: Path, stride: int) -> None:
    if stride < 2 or stride > 12:
        raise ValueError("Choose a scaffold stride between 2 and 12 annotation voxels.")
    manifest_path = atlas / "manifest.json"
    manifest_bytes = manifest_path.read_bytes()
    manifest = json.loads(manifest_bytes)
    source = atlas / "labels.npy"
    with source.open("rb") as file:
        source_hash = hashlib.file_digest(file, "sha256").hexdigest()
    if source_hash != manifest["volume_sha256"]:
        raise ValueError("Atlas labels differ from the geometry pack manifest.")
    region = next(item for item in manifest["regions"] if item["id"] == CA1)
    volume = np.load(source, mmap_mode="r", allow_pickle=False)
    midline = manifest["midline_index"]
    mask = np.isin(volume[::stride, ::stride, : int(midline + 1) : stride], region["labels"])
    occupied = int(mask.sum())
    component, count = largest_component(mask)
    repairs = remove_edge_contacts(component)
    component, _ = largest_component(component)
    if edge_contact(component) is not None:
        raise ValueError("Discarding disconnected cells introduced a new edge-only contact.")
    centers = np.argwhere(component)
    spacing = stride * manifest["spacing_mm"]
    points, tetrahedra, boundary = voxel_tetrahedra(centers, spacing)
    boundary_ids, boundary_indices = np.unique(boundary, return_inverse=True)
    boundary_metrics = surface_measurements(points[boundary_ids], boundary_indices.reshape(-1, 3))
    determinants = np.linalg.det(points[tetrahedra[:, 1:]] - points[tetrahedra[:, :1]])
    if (
        determinants.min() <= 0
        or boundary_metrics["boundary_edges"]
        or boundary_metrics["nonmanifold_edges"]
    ):
        raise ValueError(
            f"Scaffold boundary or orientation failed verification: {boundary_metrics}"
        )
    if points[:, 2].max() > (midline + 0.5) * manifest["spacing_mm"]:
        raise ValueError("Scaffold escapes its left-hemisphere bounds.")
    reconstructed_volume = determinants.sum() / 6
    expected_volume = len(centers) * spacing**3
    if not np.isclose(reconstructed_volume, expected_volume, atol=1e-12, rtol=0):
        raise ValueError("Tetrahedral volume disagrees with the occupied sample cells.")
    metadata = {
        "schema": 1,
        "label_id": CA1,
        "hemisphere": "left",
        "label_ids": region["labels"],
        "axes": manifest["axis_directions"],
        "spacing_mm": round(spacing, 6),
        "source_manifest_sha256": hashlib.sha256(manifest_bytes).hexdigest(),
        "source_volume_sha256": source_hash,
        "sampled_components": count,
        "sampled_cells": occupied,
        "kept_cells": len(centers),
        "discarded_cells": occupied - len(centers),
        "removed_edge_contact_cells_in_sample_indices": repairs,
        "tetrahedra": len(tetrahedra),
        "points": len(points),
        "volume_mm3": float(reconstructed_volume),
        "minimum_tetrahedron_volume_mm3": float(determinants.min() / 6),
        "boundary": boundary_metrics,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("xb") as file:
        np.savez_compressed(
            file,
            points_mm=points,
            tetrahedra=tetrahedra,
            boundary=boundary,
            metadata=json.dumps(metadata, allow_nan=False),
        )
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("atlas", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--stride", type=int, default=6)
    options = parser.parse_args()
    build(options.atlas, options.output, options.stride)
