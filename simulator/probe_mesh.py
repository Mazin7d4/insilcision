"""Refine CA1 mechanics while retaining the original contact triangulation."""

import argparse
import hashlib
import json
from itertools import combinations
from pathlib import Path

import numpy as np

EDGE_ORDER = np.array(list(combinations(range(4), 2)))
BOUNDARY_EDGE_ORDER = np.array(list(combinations(range(3), 2)))


def support_nodes(points, boundary):
    nodes = np.unique(boundary)
    depth = points[nodes, 1]
    return nodes[depth >= np.quantile(depth, 0.87)]


def determinants(points, tetrahedra):
    return np.linalg.det(points[tetrahedra[:, 1:]] - points[tetrahedra[:, :1]])


def refine(points, tetrahedra, boundary, method):
    fixed = support_nodes(points, boundary)
    contact = boundary
    if method == "centroid":
        centers = points[tetrahedra].mean(axis=1)
        local = np.array([[0, 1, 2, 4], [0, 1, 3, 4], [0, 2, 3, 4], [1, 2, 3, 4]])
        connectivity = np.column_stack(
            (tetrahedra, np.arange(len(points), len(points) + len(centers)))
        )
        enriched = np.vstack((points, centers))
    elif method in ("midpoint", "midpoint-skin"):
        edges, inverse = np.unique(
            np.sort(tetrahedra[:, EDGE_ORDER], axis=2).reshape(-1, 2),
            axis=0,
            return_inverse=True,
        )
        midpoints = points[edges].mean(axis=1)
        connectivity = np.column_stack((tetrahedra, inverse.reshape(-1, 6) + len(points)))
        enriched = np.vstack((points, midpoints))
        # Edge order is AB, AC, AD, BC, BD, CD. Split the octahedron between AB and CD.
        local = np.array(
            [
                [0, 4, 5, 6],
                [1, 4, 7, 8],
                [2, 5, 7, 9],
                [3, 6, 8, 9],
                [4, 9, 5, 6],
                [4, 9, 6, 8],
                [4, 9, 8, 7],
                [4, 9, 7, 5],
            ]
        )
        surface_edges = {
            tuple(edge) for edge in np.sort(boundary[:, BOUNDARY_EDGE_ORDER], axis=2).reshape(-1, 2)
        }
        supported = [i for i, edge in enumerate(edges) if tuple(edge) in surface_edges]
        supported = np.asarray(supported, dtype=int)
        supported = supported[np.isin(edges[supported], fixed).all(axis=1)]
        fixed = np.concatenate((fixed, supported + len(points)))
        if method == "midpoint-skin":
            lookup = {tuple(edge): index + len(points) for index, edge in enumerate(edges)}
            face_edges = np.sort(boundary[:, BOUNDARY_EDGE_ORDER], axis=2)
            face_midpoints = [[lookup[tuple(edge)] for edge in face] for face in face_edges]
            faces = np.column_stack((boundary, face_midpoints))
            contact = faces[:, [[0, 3, 4], [3, 1, 5], [4, 5, 2], [3, 5, 4]]].reshape(-1, 3)
    else:
        raise ValueError("Choose centroid, midpoint, or midpoint with refined skin.")

    elements = connectivity[:, local].reshape(-1, 4)
    signed = determinants(enriched, elements)
    negative = signed < 0
    elements[negative, :2] = elements[negative, :2][:, ::-1]
    parent_volumes = determinants(points, tetrahedra)
    child_volumes = np.abs(signed).reshape(-1, len(local))
    if np.any(child_volumes <= 0) or not np.allclose(child_volumes.sum(axis=1), parent_volumes):
        raise ValueError("The refined tetrahedra do not partition the original volume.")
    return enriched, elements, fixed, contact


def build(source: Path, output: Path, method: str) -> None:
    with np.load(source, allow_pickle=False) as scaffold:
        points = scaffold["points_mm"]
        tetrahedra = scaffold["tetrahedra"]
        boundary = scaffold["boundary"]
        metadata = json.loads(scaffold["metadata"].item())
    if "refinement" in metadata:
        raise ValueError("Start from an original CA1 scaffold.")
    refined, elements, fixed, contact = refine(points, tetrahedra, boundary, method)
    contact_nodes = np.arange(len(points))
    if method == "midpoint-skin":
        contact_nodes = np.union1d(contact_nodes, contact)
    metadata.update(
        refinement=method,
        parent_scaffold_sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
        contact_point_count=len(contact_nodes),
        contact_triangles=len(contact),
        fixed_nodes=len(fixed),
        points=len(refined),
        tetrahedra=len(elements),
        minimum_tetrahedron_volume_mm3=float(determinants(refined, elements).min() / 6),
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("xb") as file:
        np.savez_compressed(
            file,
            points_mm=refined,
            tetrahedra=elements,
            boundary=contact,
            contact_nodes=contact_nodes,
            fixed=fixed,
            metadata=json.dumps(metadata, allow_nan=False),
        )
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("method", choices=("centroid", "midpoint", "midpoint-skin"))
    args = parser.parse_args()
    build(args.source, args.output, args.method)
