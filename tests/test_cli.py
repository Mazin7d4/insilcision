from __future__ import annotations

import json

from typer.testing import CliRunner

from insilcision.cli import app

runner = CliRunner()


def test_help_exposes_only_implemented_commands() -> None:
    result = runner.invoke(app, ["--help"])

    assert result.exit_code == 0
    assert "doctor" in result.stdout
    assert "status" in result.stdout
    assert "scene run" not in result.stdout


def test_doctor_core_runtime_is_ready() -> None:
    result = runner.invoke(app, ["doctor", "--core-only", "--json"])

    assert result.exit_code == 0
    payload = json.loads(result.stdout)
    assert payload["core_ready"] is True
    assert isinstance(payload["simulator_ready"], bool)
    assert payload["checks"]


def test_status_is_explicit_about_validation() -> None:
    result = runner.invoke(app, ["status", "--json"])

    assert result.exit_code == 0
    payload = json.loads(result.stdout)
    assert payload["validation_level"] == 2
    assert "primary surface removal" in payload["validation_scope"].casefold()
    assert "uncalibrated CA1 loading" in payload["validation_scope"]
    assert "virtual CA1 probe contact" in payload["validation_scope"]
    assert payload["overall_completion_percent"] == 47.0


def test_upstream_audit_has_pinned_revisions() -> None:
    result = runner.invoke(app, ["upstream", "audit", "--json"])

    assert result.exit_code == 0
    payload = json.loads(result.stdout)
    assert len(payload["upstreams"]) >= 5
    assert all(len(record["revision"]) == 40 for record in payload["upstreams"])
