from pathlib import Path


def test_readme_preserves_full_scope_and_status() -> None:
    readme = Path("README.md").read_text(encoding="utf-8")

    for system in "ABCDEFGHIJ":
        assert f"System {system}" in readme
    for milestone in range(13):
        assert f"M{milestone} " in readme
    assert "Overall completion" in readme
    assert "Scientific limitations" in readme


def test_repository_text_has_no_thinkpad_specific_paths() -> None:
    forbidden = (
        "C:" + "\\Dev\\InSilcision",
        "C:" + "\\Users\\" + "mazinahmedhussain",
        "C:/Users/" + "mazinahmedhussain",
    )
    roots = (Path("src"), Path("tests"), Path("docs"))
    files = [Path("README.md"), Path("AGENTS.md"), Path("THIRD_PARTY.md"), Path("pyproject.toml")]
    text_suffixes = {".md", ".py", ".toml", ".yml", ".yaml", ".txt"}
    files.extend(
        path
        for root in roots
        for path in root.rglob("*")
        if path.is_file() and path.suffix in text_suffixes
    )

    for path in files:
        text = path.read_text(encoding="utf-8")
        assert not any(value in text for value in forbidden), f"machine-specific path in {path}"
