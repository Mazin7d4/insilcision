"""Serve compact region meshes and lossless planes from a local CCF pack."""

import gzip
import hashlib
import json
from pathlib import Path

import numpy as np

AXES = {"coronal": 0, "horizontal": 1, "sagittal": 2}


class AtlasPack:
    def __init__(self, root: Path, response_path: Path) -> None:
        self.root = root
        manifest_bytes = (root / "manifest.json").read_bytes()
        self.manifest = json.loads(manifest_bytes)
        self.manifest["pack_sha256"] = hashlib.sha256(manifest_bytes).hexdigest()
        self.manifest["pack_sha256"] = hashlib.sha256(manifest_bytes).hexdigest()
        if self.manifest["schema"] != 1:
            raise ValueError("Unsupported atlas pack version. Rebuild the local pack.")
        # Strided slices can fault across the entire Fortran-order file on Windows.
        self.volume = np.load(root / "labels.npy", allow_pickle=False)
        if self.volume.shape != tuple(self.manifest["shape"]) or self.volume.dtype != "<u4":
            raise ValueError("Atlas labels do not match the pack manifest. Rebuild the pack.")
        self.volume.setflags(write=False)
        self.regions = {0, *(region["id"] for region in self.manifest["regions"])}
        self.response = None
        if response_path.is_file():
            payload = response_path.read_bytes()
            response = json.loads(payload)
            if response.get("source_manifest_sha256") == hashlib.sha256(manifest_bytes).hexdigest():
                self.response = gzip.compress(payload, compresslevel=3, mtime=0)
        self.manifest["elastic_response"] = self.response is not None

    def surface(self, identifier: int) -> bytes:
        if identifier not in self.regions:
            raise KeyError("That structure has no region mesh in this pack.")
        return (self.root / f"surface-{identifier}.bin.gz").read_bytes()

    def section(self, plane: str, index: int) -> bytes:
        axis = AXES[plane]
        if not 0 <= index < self.volume.shape[axis]:
            raise ValueError("Slice index is outside the atlas annotation.")
        if axis == 0:
            values = self.volume[index, :, :]
        elif axis == 1:
            values = self.volume[:, index, :]
        else:
            values = self.volume[:, :, index].T
        return gzip.compress(values.tobytes(order="C"), compresslevel=3, mtime=0)
