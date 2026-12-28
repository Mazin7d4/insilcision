"""Check the precision-cutting subset maps after each complete SOFA action."""

import argparse
import json
from pathlib import Path

import numpy as np
from precision import BASELINE, CONFIG, PrecisionSession


def triangle_keys(triangles: np.ndarray, vertex_ids: np.ndarray) -> set[tuple]:
    return {tuple(triangle) for triangle in np.sort(vertex_ids[triangles], axis=1).tolist()}


def mapping_sizes_ok(
    forward: np.ndarray, inverse: np.ndarray, source_count: int, target_count: int
) -> bool:
    return bool(
        len(forward) == source_count
        and len(inverse) == target_count
        and np.all((inverse >= 0) & (inverse < source_count))
        and np.array_equal(forward[inverse], np.arange(target_count))
        and np.count_nonzero((forward >= 0) & (forward < target_count)) == target_count
    )


class TopologyAudit:
    def __init__(self, session: PrecisionSession) -> None:
        self.cloth = session.env.cloth
        rest = self.cloth.mechanical_object.rest_position.array()
        self.rest_ids = {tuple(row): index for index, row in enumerate(rest.tolist())}
        if len(self.rest_ids) != len(rest):
            raise ValueError("Reference vertex identity is ambiguous.")
        ids = np.arange(len(rest))
        self.primary_initial = triangle_keys(self.cloth.cloth_topology.triangles.array(), ids)
        self.views = {
            "path": (
                self.cloth.cloth_subset_on_path,
                self.cloth.cloth_subset_topology_on_path,
                triangle_keys(self.cloth.initial_triangles_on_path, ids),
            ),
            "off_path": (
                self.cloth.cloth_subset_off_path,
                self.cloth.cloth_subset_topology_off_path,
                triangle_keys(self.cloth.initial_triangles_off_path, ids),
            ),
        }

    def check(self, frame: int) -> dict:
        rest = self.cloth.mechanical_object.rest_position.array()
        original_ids = np.array([self.rest_ids[tuple(row)] for row in rest.tolist()], dtype=int)
        if len(set(original_ids.tolist())) != len(rest):
            raise ValueError("Primary topology no longer has unique original vertex identities.")
        triangles = self.cloth.cloth_topology.triangles.array()
        remaining = triangle_keys(triangles, original_ids)
        if not remaining <= self.primary_initial or len(remaining) != len(triangles):
            raise ValueError("Primary topology could not be tracked through deletion.")
        removed = self.primary_initial - remaining
        row = {
            "frame": frame,
            "removed_primary": len(removed),
        }
        for name, (node, topology, reference) in self.views.items():
            mapping = node.getObject("SubsetTopologicalMapping")
            point_forward = np.asarray(mapping.findData("pointS2D").value, dtype=np.int64)
            point_inverse = np.asarray(mapping.findData("pointD2S").value, dtype=np.int64)
            face_forward = np.asarray(mapping.findData("triangleS2D").value, dtype=np.int64)
            face_inverse = np.asarray(mapping.findData("triangleD2S").value, dtype=np.int64)
            subset_faces = topology.triangles.array()
            point_ok = mapping_sizes_ok(
                point_forward, point_inverse, len(rest), topology.nbPoints.value
            )
            face_ok = mapping_sizes_ok(
                face_forward, face_inverse, len(triangles), len(subset_faces)
            )
            valid_face_indices = not subset_faces.size or subset_faces.max() < len(point_inverse)
            expected = reference & remaining
            geometry_ok = bool(
                point_ok
                and face_ok
                and valid_face_indices
                and np.array_equal(
                    np.sort(point_inverse[subset_faces], axis=1),
                    np.sort(triangles[face_inverse], axis=1),
                )
                and triangle_keys(subset_faces, original_ids[point_inverse]) == expected
            )
            row[name] = {
                "point_map_reciprocal": point_ok,
                "face_map_reciprocal": face_ok,
                "exact_triangle_identity": geometry_ok,
                "removed_primary_within_initial_subset": len(reference & removed),
                "remaining_reported_by_subset_topology": len(subset_faces),
                "remaining_expected_from_primary_topology": len(expected),
            }
        return row


def audit(output: Path) -> None:
    session = PrecisionSession()
    try:
        session.reset()
        checker = TopologyAudit(session)
        frames = [checker.check(0)]
        for count, action in BASELINE:
            for _ in range(count):
                state = session.step(action)
                frames.append(checker.check(state["frame"]))
        result = {
            "config": CONFIG,
            "checked_frames": len(frames),
            "exact_subset_geometry_at_all_frames": all(
                entry[name]["exact_triangle_identity"]
                for entry in frames
                for name in ("path", "off_path")
            ),
            "final": frames[-1],
            "frames": frames,
        }
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        print(
            json.dumps({key: value for key, value in result.items() if key != "frames"}, indent=2)
        )
        if not result["exact_subset_geometry_at_all_frames"]:
            raise RuntimeError("SOFA's subset maps failed exact primary-triangle correspondence.")
    finally:
        session.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    audit(parser.parse_args().output)
