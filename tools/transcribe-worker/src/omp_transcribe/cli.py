"""Typer entry point for `omp-transcribe`."""

from __future__ import annotations

import shutil
import socket
from typing import Annotated

import typer

from omp_transcribe.config import (
    DEFAULT_MODEL,
    DEFAULT_SITE,
    ConfigError,
    LocalPaths,
    load_config,
    normalize_site,
    validate_model,
)
from omp_transcribe.device import DeviceAuthorizationError
from omp_transcribe.install import InstallError, PreflightError, check_prerequisites
from omp_transcribe.keychain import Keychain, KeychainError
from omp_transcribe.setup import (
    SetupError,
    setup_worker,
    show_logs,
    status_report,
    uninstall_worker,
)
from omp_transcribe.site import SiteClient
from omp_transcribe.speakers import Diarizer
from omp_transcribe.worker import Engine, log, run_worker

app = typer.Typer(
    no_args_is_help=True,
    help="Set up and run a transcription worker for Open Minutes.",
)


def _fail(message: str, code: int = 1) -> None:
    typer.echo(f"Error: {message}", err=True)
    raise typer.Exit(code)


@app.command()
def setup(
    site: Annotated[
        str, typer.Option("--site", help="Site origin (default: production).")
    ] = DEFAULT_SITE,
    name: Annotated[
        str | None,
        typer.Option("--name", help="Computer name shown in the admin."),
    ] = None,
    model: Annotated[
        str, typer.Option("--model", help="mlx-audio model name.")
    ] = DEFAULT_MODEL,
    speakers: Annotated[
        bool,
        typer.Option(
            "--speakers/--no-speakers",
            help="Label speakers with pyannote (needs a Hugging Face token).",
        ),
    ] = True,
) -> None:
    """Check prerequisites, authorize this Mac, and install its LaunchAgent."""
    try:
        prerequisites = check_prerequisites()
        chosen_name = name
        if chosen_name is None:
            default_name = socket.gethostname().split(".", 1)[0] or "Mac"
            chosen_name = typer.prompt(
                "Name this computer",
                default=default_name[:80],
            )
        result = setup_worker(
            site,
            chosen_name,
            model,
            speakers=speakers,
            prerequisites=prerequisites,
        )
    except (
        PreflightError,
        ConfigError,
        KeychainError,
        DeviceAuthorizationError,
        SetupError,
        InstallError,
    ) as error:
        _fail(str(error))
        return
    except KeyboardInterrupt:
        typer.echo("Stopped.", err=True)
        raise typer.Exit(130) from None
    action = "Authorized and installed" if result.reauthorized else "Updated"
    typer.echo(
        f"{action} {result.config.name} for {result.config.site} "
        f"with {result.config.model}"
        + (f" and speaker labels by {result.config.diarizer}." if result.config.diarizer else ".")
    )
    typer.echo(f"Worker command: {result.executable}")
    typer.echo(f"Log file: {result.log_file}")


@app.command()
def run(
    site: Annotated[
        str | None,
        typer.Option("--site", help="Site origin; defaults to the installed config."),
    ] = None,
    model: Annotated[
        str | None,
        typer.Option("--model", help="mlx-audio model, or test-echo."),
    ] = None,
    once: Annotated[
        bool, typer.Option("--once", help="Do at most one job, then exit.")
    ] = False,
    chunk_minutes: Annotated[
        int,
        typer.Option("--chunk-minutes", min=1, help="Length of each audio piece."),
    ] = 10,
    idle_minutes: Annotated[
        float,
        typer.Option(
            "--idle-minutes", min=0.01, help="How long to wait when no job is waiting."
        ),
    ] = 10.0,
    speakers: Annotated[
        bool | None,
        typer.Option(
            "--speakers/--no-speakers",
            help="Label speakers; defaults to the installed config.",
        ),
    ] = None,
) -> None:
    """Run the worker in the foreground with the Keychain credential."""
    try:
        local = LocalPaths.for_user()
        config = load_config(local.config_file)
        chosen_site = normalize_site(site or (config.site if config else DEFAULT_SITE))
        chosen_model = validate_model(model or (config.model if config else DEFAULT_MODEL))
        diarizer_name = config.diarizer if config else None
        if speakers is True and not diarizer_name:
            diarizer_name = Diarizer().name
        elif speakers is False:
            diarizer_name = None
    except ConfigError as error:
        _fail(str(error))
        return
    if not shutil.which("ffmpeg"):
        _fail("ffmpeg is missing: brew install ffmpeg")
        return
    try:
        token = Keychain().get()
    except KeychainError as error:
        _fail(str(error))
        return
    if not token:
        log("No worker credential is stored. Run `omp-transcribe setup` first.")
        raise typer.Exit(0)
    code = run_worker(
        SiteClient(chosen_site, token),
        Engine(chosen_model),
        chunk_minutes=chunk_minutes,
        idle_minutes=idle_minutes,
        once=once,
        diarizer=Diarizer(diarizer_name) if diarizer_name else None,
    )
    if code:
        raise typer.Exit(code)


@app.command()
def status() -> None:
    """Show local installation, service state, settings, and credential state."""
    try:
        for line in status_report():
            typer.echo(line)
    except (ConfigError, KeychainError) as error:
        _fail(str(error))


@app.command()
def logs(
    follow: Annotated[
        bool, typer.Option("--follow", "-f", help="Keep printing new log lines.")
    ] = False,
) -> None:
    """Print the persistent worker log, optionally following it."""
    try:
        show_logs(follow=follow)
    except KeyboardInterrupt:
        raise typer.Exit(0) from None


@app.command()
def uninstall() -> None:
    """Stop and remove the LaunchAgent, installed files, config, and credential."""
    try:
        removed = uninstall_worker()
    except (InstallError, KeychainError) as error:
        _fail(str(error))
        return
    for item in removed:
        typer.echo(item[0].upper() + item[1:])


__all__ = ["app"]
