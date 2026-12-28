"""Verify and preview the pinned Allen CCF 2017 25 µm annotation."""

from __future__ import annotations

import base64
import gzip
import hashlib
import json
import math
import sys
from array import array
from pathlib import Path
from typing import BinaryIO

ANNOTATION = "annotation_25.nrrd"
STRUCTURES = "structure-graph-1.json"
ANNOTATION_URL = (
    "https://download.alleninstitute.org/informatics-archive/current-release/"
    "mouse_ccf/annotation/ccf_2017/annotation_25.nrrd"
)
STRUCTURES_URL = "https://api.brain-map.org/api/v2/structure_graph_download/1.json"
INPUTS = {
    ANNOTATION: (
        ANNOTATION_URL,
        "c620cbcc562183e4dcd40250d440130501781f74b41de35b1c1bdabace290c42",
    ),
    STRUCTURES: (
        STRUCTURES_URL,
        "b5f0d024d1df09ee18aef15093f55240f4a70b3924ee9689add612dadff80386",
    ),
}
ORIENTATION_URL = (
    "https://allensdk.readthedocs.io/en/v2.3.0/_static/examples/nb/reference_space.html"
    "#downloading-an-annotation-volume"
)
SIZES = (528, 320, 456)
STEP_MM = 0.025
AXES = ("anterior to posterior", "superior to inferior", "left to right")


def read_header(source: BinaryIO) -> dict[str, str]:
    if source.readline(32).strip() != b"NRRD0004":
        raise ValueError("Expected the pinned Allen NRRD0004 format.")
    fields = {}
    remaining_header = 4096
    while remaining_header:
        raw = source.readline(remaining_header)
        remaining_header -= len(raw)
        if raw in (b"\r\n", b"\n"):
            return fields
        if not raw.endswith(b"\n"):
            break
        line = raw.decode("ascii").strip()
        if not line.startswith("#"):
            key, separator, value = line.partition(":")
            if not separator or key in fields:
                raise ValueError("Invalid NRRD header field.")
            fields[key] = value.strip()
    raise ValueError("Missing NRRD header terminator within 4 KiB.")


def read_annotation(path: Path) -> tuple[dict[str, str], array]:
    expected = {
        "dimension": "3",
        "sizes": " ".join(map(str, SIZES)),
        "type": "unsigned int",
        "encoding": "gzip",
        "endian": "little",
        "space directions": "(25,0,0) (0,25,0) (0,0,25)",
        "space origin": "(0,0,0)",
        "space": "left-posterior-superior",
    }
    count = math.prod(SIZES)
    with path.open("rb") as source:
        header = read_header(source)
        if any(header.get(key) != value for key, value in expected.items()):
            raise ValueError("NRRD geometry or encoding differs from the pinned Allen volume.")
        with gzip.GzipFile(fileobj=source) as payload:
            voxels = array("I")
            if voxels.itemsize != 4:
                raise ValueError("This platform does not use 4-byte unsigned int arrays.")
            chunk_bytes = SIZES[0] * SIZES[1] * voxels.itemsize
            for _ in range(SIZES[2]):
                chunk = payload.read(chunk_bytes)
                if len(chunk) != chunk_bytes:
                    raise ValueError("The decompressed annotation is truncated.")
                voxels.frombytes(chunk)
            if payload.read(1):
                raise ValueError("The decompressed annotation exceeds the declared dimensions.")
        if sys.byteorder != "little":
            voxels.byteswap()
    if len(voxels) != count:
        raise ValueError("Voxel count differs from the declared dimensions.")
    return header, voxels


def read_structures(path: Path) -> dict[int, dict]:
    graph = json.loads(path.read_bytes())
    if graph.get("success") is not True:
        raise ValueError("Expected a successful Allen structure graph response.")
    roots = graph.get("msg", [])
    if len(roots) != 1 or roots[0]["id"] != 997:
        raise ValueError("Expected the Allen mouse ontology root (997).")
    pending = list(roots)
    structures = {}
    while pending:
        node = pending.pop()
        label = node["id"]
        color = node["color_hex_triplet"]
        if label in structures or len(color) != 6:
            raise ValueError(f"Invalid ontology entry for structure {label}.")
        rgb = list(bytes.fromhex(color))
        structures[label] = {
            "name": node["name"],
            "acronym": node["acronym"],
            "rgb": rgb,
            "parent": node["parent_structure_id"],
        }
        pending.extend(node["children"])
    return structures


def coronal_slice(voxels: array, sizes: tuple[int, int, int], index: int) -> array:
    ap, dv, lr = sizes
    if not 0 <= index < ap:
        raise ValueError(f"Coronal slice must be between 0 and {ap - 1}.")
    return array(
        "I",
        (voxels[index + ap * (row + dv * column)] for row in range(dv) for column in range(lr)),
    )


def verify_inputs(input_dir: Path) -> None:
    for name, (_, digest) in INPUTS.items():
        with (input_dir / name).open("rb") as source:
            actual_digest = hashlib.file_digest(source, "sha256").hexdigest()
        if actual_digest != digest:
            raise ValueError(f"{name} SHA-256 differs from the verified snapshot.")


def verify_ccf(input_dir: Path, output_dir: Path, index: int) -> dict:
    if not 0 <= index < SIZES[0]:
        raise ValueError(f"Coronal slice must be between 0 and {SIZES[0] - 1}.")
    verify_inputs(input_dir)
    header, voxels = read_annotation(input_dir / ANNOTATION)
    structures = read_structures(input_dir / STRUCTURES)
    ids = set(voxels) - {0}
    missing = ids - structures.keys()
    if missing:
        raise ValueError(f"Annotation contains unrecognized structure IDs: {sorted(missing)}.")
    section = coronal_slice(voxels, SIZES, index)
    section_ids = set(section) - {0}
    if sys.byteorder != "little":
        section.byteswap()
    preview = {
        "width": SIZES[2],
        "height": SIZES[1],
        "index": index,
        "position_mm": round(index * STEP_MM, 4),
        "spacing_mm": STEP_MM,
        "structures": {label: structures[label] for label in sorted(section_ids)},
        "data": base64.b64encode(section.tobytes()).decode("ascii"),
    }
    template = Path(__file__).with_name("ccf_preview.html").read_text(encoding="utf-8")
    html = template.replace("__SLICE_DATA__", json.dumps(preview).replace("<", "\\u003c"))
    report = {
        "atlas": "Allen Mouse CCFv3",
        "annotation_release": "ccf_2017",
        "shape_voxels": list(SIZES),
        "voxel_count": len(voxels),
        "spacing_mm": [STEP_MM] * 3,
        "axis_directions": list(AXES),
        "origin_mm_in_atlas_axes": [0, 0, 0],
        "voxel_to_atlas_mm": [
            [STEP_MM, 0, 0, 0],
            [0, STEP_MM, 0, 0],
            [0, 0, STEP_MM, 0],
            [0, 0, 0, 1],
        ],
        "axis_orientation_source": ORIENTATION_URL,
        "nrrd_header": header,
        "annotation_labels_excluding_background": len(ids),
        "ontology_structures": len(structures),
        "unknown_annotation_labels": [],
        "coronal_slice": {"ap_index": index, "structure_ids": sorted(section_ids)},
        "inputs": {
            name: {"source": url, "sha256": digest} for name, (url, digest) in INPUTS.items()
        },
        "terms": "https://alleninstitute.org/legal/terms-of-use",
        "citation": "https://doi.org/10.1016/j.cell.2020.04.007",
    }
    output_dir.mkdir(parents=True)
    (output_dir / "coronal.html").write_text(html, encoding="utf-8")
    (output_dir / "provenance.json").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    return report
