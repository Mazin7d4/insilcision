from array import array
from io import BytesIO

import pytest

from insilcision.ccf import coronal_slice, read_header


def test_coronal_slice_preserves_dv_rows_and_lr_columns() -> None:
    volume = array("I", range(18))
    assert coronal_slice(volume, (2, 3, 3), 1).tolist() == [1, 7, 13, 3, 9, 15, 5, 11, 17]


def test_nrrd_header_leaves_the_stream_at_the_payload() -> None:
    source = BytesIO(b"NRRD0004\r\n# comment\r\nencoding: gzip\r\n\r\ncompressed")
    assert read_header(source) == {"encoding": "gzip"}
    assert source.read() == b"compressed"
    with pytest.raises(ValueError, match="terminator"):
        read_header(BytesIO(b"NRRD0004\nencoding: gzip\n"))
