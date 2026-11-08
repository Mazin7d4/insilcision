"""Typer application implementing the verified M0 command surface."""

from __future__ import annotations

import json
from typing import Annotated

import typer

from insilcision import __version__
from insilcision.diagnostics import collect_checks, core_is_ready, simulator_is_ready
from insilcision.upstreams import UPSTREAMS

app = typer.Typer(
    name="insilcision",
    help="CLI for reproducible, simulation-only autonomous surgery research.",
    no_args_is_help=True,
    pretty_exceptions_enable=False,
)
upstream_app = typer.Typer(help="Inspect pinned third-party foundation audits.")
app.add_typer(upstream_app, name="upstream")


def _version_callback(value: bool) -> None:
    if value:
        typer.echo(__version__)
        raise typer.Exit()


@app.callback()
def main(
    version: Annotated[
        bool | None,
        typer.Option("--version", callback=_version_callback, is_eager=True, help="Show version."),
    ] = None,
) -> None:
    """Operate verified InSilcision capabilities; unavailable features are not exposed."""


@app.command()
def doctor(
    as_json: Annotated[bool, typer.Option("--json", help="Emit machine-readable JSON.")] = False,
    core_only: Annotated[
        bool,
        typer.Option(
            "--core-only",
            help="Require only the lightweight CLI runtime, not the SOFA simulator stack.",
        ),
    ] = False,
) -> None:
    """Inspect the host, core tools, and optional simulation runtime."""

    checks = collect_checks()
    core_ready = core_is_ready(checks)
    simulator_ready = simulator_is_ready(checks)
    payload = {
        "core_ready": core_ready,
        "simulator_ready": simulator_ready,
        "checks": [check.as_dict() for check in checks],
    }
    if as_json:
        typer.echo(json.dumps(payload, indent=2))
    else:
        for check in checks:
            typer.echo(f"[{check.status.upper():4}] {check.name}: {check.detail}")
        typer.echo(f"Core CLI: {'READY' if core_ready else 'NOT READY'}")
        typer.echo(f"SOFA simulation: {'READY' if simulator_ready else 'NOT READY'}")

    if not core_ready:
        raise typer.Exit(code=1)
    if not core_only and not simulator_ready:
        raise typer.Exit(code=2)


@app.command()
def status(
    as_json: Annotated[bool, typer.Option("--json", help="Emit machine-readable JSON.")] = False,
) -> None:
    """Report verified project progress without inferring simulation capability."""

    checks = collect_checks()
    payload = {
        "version": __version__,
        "overall_completion_percent": 7.0,
        "active_milestone": "M0 — Repository, licensing audit, CLI, reproducible environment",
        "core_ready": core_is_ready(checks),
        "simulator_ready": simulator_is_ready(checks),
        "validation_level": 1,
        "latest_verified_date": "2026-11-08",
        "next_acceptance_criterion": (
            "Execute pinned SOFA_ENV precision cutting headlessly and persist a real state trace."
        ),
    }
    if as_json:
        typer.echo(json.dumps(payload, indent=2))
        return
    typer.echo(f"InSilcision {payload['version']}")
    typer.echo(f"Overall completion: {payload['overall_completion_percent']:.1f}%")
    typer.echo(f"Active milestone: {payload['active_milestone']}")
    typer.echo(f"Core CLI: {'READY' if payload['core_ready'] else 'NOT READY'}")
    typer.echo(f"SOFA simulation: {'READY' if payload['simulator_ready'] else 'NOT READY'}")
    typer.echo(
        f"Validation level achieved: {payload['validation_level']} (software verification only)"
    )
    typer.echo(f"Next: {payload['next_acceptance_criterion']}")


@upstream_app.command("audit")
def upstream_audit(
    as_json: Annotated[bool, typer.Option("--json", help="Emit machine-readable JSON.")] = False,
) -> None:
    """Show pinned upstream revisions, licenses, and adoption decisions."""

    records = [upstream.as_dict() for upstream in UPSTREAMS]
    if as_json:
        typer.echo(json.dumps({"upstreams": records}, indent=2))
        return
    for upstream in UPSTREAMS:
        typer.echo(f"{upstream.name} @ {upstream.revision}")
        typer.echo(f"  License: {upstream.license}")
        typer.echo(f"  Role: {upstream.role}")
        typer.echo(f"  Decision: {upstream.disposition}")
        typer.echo(f"  Evidence: {upstream.verification}")


if __name__ == "__main__":
    app()
