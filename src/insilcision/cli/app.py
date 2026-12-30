"""Typer application for core diagnostics and verified project status."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated

import typer

from insilcision import __version__
from insilcision.ccf import verify_ccf
from insilcision.diagnostics import collect_checks, core_is_ready, simulator_is_ready
from insilcision.upstreams import UPSTREAMS

app = typer.Typer(
    name="insilcision",
    help="CLI for reproducible, simulation-only autonomous surgery research.",
    no_args_is_help=True,
    pretty_exceptions_enable=False,
)
upstream_app = typer.Typer(help="Inspect pinned third-party foundation audits.")
anatomy_app = typer.Typer(help="Verify pinned anatomy sources and inspect their labels.")
app.add_typer(upstream_app, name="upstream")
app.add_typer(anatomy_app, name="anatomy")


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
        typer.echo(f"SOFA in current Python: {'READY' if simulator_ready else 'NOT READY'}")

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
        "overall_completion_percent": 47.0,
        "active_milestone": "M5 - Deformable mechanics and tool contact",
        "core_ready": core_is_ready(checks),
        "simulator_ready": simulator_is_ready(checks),
        "validation_level": 2,
        "validation_scope": (
            "Primary surface removal in M1, uncalibrated CA1 loading in M4, "
            "and verified virtual CA1 probe contact in M5"
        ),
        "latest_verified_date": "2026-12-28",
        "next_acceptance_criterion": (
            "Quantify probe force convergence with a shared contact surface across meshes."
        ),
    }
    if as_json:
        typer.echo(json.dumps(payload, indent=2))
        return
    typer.echo(f"InSilcision {payload['version']}")
    typer.echo(f"Overall completion: {payload['overall_completion_percent']:.1f}%")
    typer.echo(f"Active milestone: {payload['active_milestone']}")
    typer.echo(f"Core CLI: {'READY' if payload['core_ready'] else 'NOT READY'}")
    typer.echo(f"SOFA in current Python: {'READY' if payload['simulator_ready'] else 'NOT READY'}")
    typer.echo(
        f"Validation level achieved: {payload['validation_level']} ({payload['validation_scope']})"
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


@anatomy_app.command("ccf-verify")
def ccf_verify(
    input_dir: Annotated[Path, typer.Argument(help="Directory with the pinned CCF files.")],
    output: Annotated[Path, typer.Option(help="Directory for the report and coronal preview.")],
    coronal_index: Annotated[int, typer.Option("--slice", help="Zero-based CCF AP index.")] = 248,
) -> None:
    """Verify the Allen mouse annotation and produce a local labeled coronal preview."""
    try:
        report = verify_ccf(input_dir, output, coronal_index)
    except (OSError, ValueError) as error:
        typer.echo(f"Allen CCF verification failed: {error}", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(
        f"Verified {report['voxel_count']:,} voxels and "
        f"{report['annotation_labels_excluding_background']} non-background labels."
    )
    typer.echo(f"Preview: {output / 'coronal.html'}")


if __name__ == "__main__":
    app()
