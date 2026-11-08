from pathlib import Path


def test_readme_preserves_full_scope_and_status() -> None:
    readme = Path("README.md").read_text(encoding="utf-8")

    for system in "ABCDEFGHIJ":
        assert f"System {system}" in readme
    for milestone in range(13):
        assert f"M{milestone} " in readme
    assert "Overall completion" in readme
    assert "Scientific limitations" in readme
