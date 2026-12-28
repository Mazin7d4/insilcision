"""Build a local Studio pack from the verified Allen annotation and ontology."""

import argparse
import gzip
import hashlib
import json
import struct
from itertools import product
from pathlib import Path

import numpy as np
import scipy
import skimage
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from skimage.measure import marching_cubes

from insilcision.ccf import (
    ANNOTATION,
    AXES,
    INPUTS,
    SIZES,
    STEP_MM,
    STRUCTURES,
    read_annotation,
    read_structures,
    verify_inputs,
)

# Each selected structure includes all descendants in the pinned structure graph.
# Smaller hippocampal fields use the full annotation grid.
REGIONS = {
    382: ("hippocampal", 1),
    463: ("hippocampal", 2),
    726: ("hippocampal", 2),
    672: ("striatal", 2),
    549: ("diencephalic", 2),
    1097: ("diencephalic", 2),
    512: ("cerebellar", 3),
    776: ("fiber tract", 2),
}


def descendants(structures: dict[int, dict], root: int) -> list[int]:
    children: dict[int, list[int]] = {}
    for identifier, node in structures.items():
        children.setdefault(node["parent"], []).append(identifier)
    result = []
    pending = [root]
    while pending:
        identifier = pending.pop()
        pending.extend(children.get(identifier, []))
        result.append(identifier)
    return sorted(result)


def surface_measurements(vertices: np.ndarray, faces: np.ndarray) -> dict:
    triangles = vertices[faces]
    areas = (
        np.linalg.norm(
            np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0]), axis=1
        )
        / 2
    )
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges.sort(axis=1)
    edges, counts = np.unique(edges, axis=0, return_counts=True)
    graph = coo_matrix(
        (np.ones(len(edges), dtype=np.uint8), (edges[:, 0], edges[:, 1])),
        shape=(len(vertices), len(vertices)),
    ).tocsr()
    components, _ = connected_components(graph, directed=False)
    return {
        "vertices": len(vertices),
        "triangles": len(faces),
        "connected_components": int(components),
        "boundary_edges": int(np.count_nonzero(counts == 1)),
        "nonmanifold_edges": int(np.count_nonzero(counts > 2)),
        "degenerate_triangles": int(np.count_nonzero(areas == 0)),
        "area_mm2": float(areas.sum()),
        "bounds_mm": [vertices.min(axis=0).tolist(), vertices.max(axis=0).tolist()],
    }


def surface(mask: np.ndarray, stride: int) -> tuple[np.ndarray, np.ndarray, dict]:
    occupied = np.nonzero(mask)
    if not occupied[0].size:
        raise ValueError("The atlas label selection is empty.")
    minimum = np.array([indices.min() for indices in occupied])
    maximum = [indices.max() + 1 for indices in occupied]
    crop = mask[tuple(slice(low, high) for low, high in zip(minimum, maximum, strict=True))]
    padded = np.pad(crop.astype(np.float32), 1)
    vertices, faces, _, _ = marching_cubes(padded, level=0.5, allow_degenerate=False)

    fractions = vertices - np.floor(vertices)
    on_edges = np.count_nonzero(fractions > 1e-6, axis=1) <= 1
    samples = ndimage.map_coordinates(padded, vertices[on_edges].T, order=1)
    source_error = float(np.abs(samples - 0.5).max())
    cells = np.floor(vertices[~on_edges]).astype(int)
    corners = cells[:, None, :] + np.array(list(product((0, 1), repeat=3)))[None, :, :]
    values = padded[tuple(corners.transpose(2, 0, 1))]
    if source_error > 1e-6 or not np.all(np.ptp(values, axis=1) == 1):
        raise ValueError("Extracted vertices do not correspond to a sampled mask boundary.")

    vertices = (vertices.astype(np.float64) - 1 + minimum) * (stride * STEP_MM)
    centered = vertices - vertices.mean(axis=0)
    a, b, c = centered[faces].transpose(1, 0, 2)
    signed_volume = float(np.einsum("ij,ij->", a, np.cross(b, c)) / 6)
    if signed_volume < 0:
        faces = faces[:, ::-1].copy()
    metrics = surface_measurements(vertices, faces)
    if (
        not np.isfinite(vertices).all()
        or metrics["boundary_edges"]
        or metrics["degenerate_triangles"]
    ):
        raise ValueError(
            f"Surface failed closed edge-incidence or finite geometry checks: {metrics}"
        )
    metrics.update(
        {
            "sample_spacing_mm": round(stride * STEP_MM, 6),
            "sample_voxels": int(occupied[0].size),
            "max_edge_isovalue_error": source_error,
            "interior_cell_vertices": int(np.count_nonzero(~on_edges)),
            "enclosed_volume_mm3": abs(signed_volume),
            "edge_incidence": "closed" if not metrics["nonmanifold_edges"] else "nonmanifold",
        }
    )
    return vertices, faces, metrics


def write_surface(output: Path, identifier: int, mask: np.ndarray, stride: int) -> dict:
    vertices, faces, metrics = surface(mask, stride)
    payload = struct.pack("<II", len(vertices), len(faces))
    payload += vertices.astype("<f4").tobytes() + faces.astype("<u4").tobytes()
    packed = gzip.compress(payload, compresslevel=6, mtime=0)
    (output / f"surface-{identifier}.bin.gz").write_bytes(packed)
    metrics["sha256"] = hashlib.sha256(packed).hexdigest()
    return metrics


def build(input_dir: Path, output: Path) -> None:
    verify_inputs(input_dir)
    _, voxels = read_annotation(input_dir / ANNOTATION)
    volume = np.asarray(voxels, dtype="<u4").reshape(SIZES, order="F")
    structures = read_structures(input_dir / STRUCTURES)
    output.mkdir(parents=True)
    region_records = []
    overview = write_surface(output, 0, volume[::4, ::4, ::4] != 0, 4)
    for identifier, (family, stride) in REGIONS.items():
        labels = descendants(structures, identifier)
        mask = np.isin(volume[::stride, ::stride, ::stride], labels)
        measurements = write_surface(output, identifier, mask, stride)
        if identifier == 382 and measurements["nonmanifold_edges"]:
            raise ValueError("Field CA1 failed the closed two-face edge requirement.")
        region_records.append(
            dict(
                structures[identifier], id=identifier, family=family, labels=labels, **measurements
            )
        )
        print(f"{structures[identifier]['name']}: {measurements['triangles']:,} triangles")
    volume_path = output / "labels.npy"
    np.save(volume_path, volume, allow_pickle=False)
    with volume_path.open("rb") as file:
        volume_hash = hashlib.file_digest(file, "sha256").hexdigest()
    manifest = {
        "schema": 1,
        "atlas": "Allen Mouse CCFv3",
        "release": "ccf_2017",
        "axis_directions": AXES,
        "shape": SIZES,
        "spacing_mm": STEP_MM,
        "origin_mm": [0, 0, 0],
        "midline_index": (SIZES[2] - 1) / 2,
        "mesh_method": "Lewiner marching cubes, nearest sample stride, 0.5 binary isovalue",
        "dependencies": {
            "numpy": np.__version__,
            "scipy": scipy.__version__,
            "scikit_image": skimage.__version__,
        },
        "inputs": {name: {"url": url, "sha256": digest} for name, (url, digest) in INPUTS.items()},
        "license_url": "https://alleninstitute.org/legal/terms-of-use",
        "citation_url": "https://doi.org/10.1016/j.cell.2020.04.007",
        "volume_sha256": volume_hash,
        "overview": overview,
        "regions": region_records,
        "structures": structures,
    }
    pending_manifest = output / "manifest.json.part"
    pending_manifest.write_text(
        json.dumps(manifest, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    pending_manifest.replace(output / "manifest.json")
    print(f"Atlas pack ready at {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_dir", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.input_dir, args.output)
