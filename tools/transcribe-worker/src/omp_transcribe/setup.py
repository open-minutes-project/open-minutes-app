"""Idempotent setup, status, logs, and uninstall workflows."""

from __future__ import annotations

import os
import subprocess
import sys
import time
import webbrowser
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import TextIO

from omp_transcribe.config import (
    WorkerConfig,
    LocalPaths,
    load_config,
    normalize_site,
    save_config,
    validate_model,
    validate_worker_name,
)
from omp_transcribe.device import DeviceClient, authorize_and_enroll
from omp_transcribe.install import (
    Prerequisites,
    check_prerequisites,
    install_worker,
    remove_install,
    render_plist,
    service_state,
    start_agent,
    stop_agent,
    write_plist,
)
from omp_transcribe.keychain import Keychain, KeychainError
from omp_transcribe.site import SiteClient, SiteError, WorkerRevoked
from omp_transcribe.speakers import MODEL as SPEAKER_MODEL
from omp_transcribe.speakers import access_help, hf_token_file

Runner = Callable[..., subprocess.CompletedProcess[str]]


class SetupError(RuntimeError):
    """Setup or status could not complete safely."""


@dataclass(frozen=True)
class SetupResult:
    """What setup installed, for the final summary."""

    config: WorkerConfig
    executable: Path
    log_file: Path
    reauthorized: bool


def setup_worker(
    site: str,
    name: str,
    model: str,
    *,
    speakers: bool = True,
    paths: LocalPaths | None = None,
    prerequisites: Prerequisites | None = None,
    keychain: Keychain | None = None,
    device_client: DeviceClient | None = None,
    site_client_factory: Callable[[str, str], SiteClient] = SiteClient,
    open_browser: Callable[[str], bool] = webbrowser.open,
    echo: Callable[[str], None] = print,
    runner: Runner = subprocess.run,
) -> SetupResult:
    """Checks prerequisites, reuses or enrolls a credential, and installs launchd.

    With `speakers`, it also installs pyannote and downloads its gated model,
    which needs a Hugging Face token saved by `hf auth login`.
    """
    checked_site = normalize_site(site)
    checked_name = validate_worker_name(name)
    checked_model = validate_model(model)
    local = paths or LocalPaths.for_user()
    resolved_prerequisites = prerequisites or check_prerequisites()
    if speakers and not hf_token_file(local.home).is_file():
        raise SetupError(f"Speaker labels need a Hugging Face token. {access_help()}")
    wallet = keychain or Keychain()

    existing = wallet.get()
    remote_name = checked_name
    reauthorized = False
    if existing:
        try:
            identity = site_client_factory(checked_site, existing).status()
            remote_name = identity.name
        except WorkerRevoked:
            existing = None
        except SiteError as error:
            raise SetupError(f"Couldn't check the stored worker credential: {error}") from error
    if not existing:
        client = device_client or DeviceClient(checked_site)
        enrollment = authorize_and_enroll(
            checked_site,
            checked_name,
            client=client,
            open_browser=open_browser,
            emit=echo,
        )
        wallet.set(enrollment.token)
        remote_name = checked_name
        reauthorized = True

    config = WorkerConfig(
        site=checked_site,
        name=remote_name,
        model=checked_model,
        diarizer=SPEAKER_MODEL if speakers else None,
    )
    save_config(local.config_file, config)
    stop_agent(runner=runner)
    executable = install_worker(
        local, resolved_prerequisites, speakers=speakers, runner=runner
    )
    if speakers:
        echo(f"Downloading {SPEAKER_MODEL}…")
        checked = runner(
            [str(local.python), "-m", "omp_transcribe.speakers"],
            capture_output=True,
            text=True,
            check=False,
        )
        if checked.returncode != 0:
            detail = (checked.stderr or checked.stdout or "").strip()[-500:]
            raise SetupError(
                "The worker is stopped: it couldn't load the speaker-label model. "
                + (detail or access_help())
                + " Then run setup again."
            )
    local.log_file.parent.mkdir(parents=True, exist_ok=True)
    write_plist(
        local.launch_agent,
        render_plist(executable, local, resolved_prerequisites.ffmpeg),
    )
    start_agent(local.launch_agent, runner=runner)
    return SetupResult(
        config=config,
        executable=executable,
        log_file=local.log_file,
        reauthorized=reauthorized,
    )


def status_report(
    *,
    paths: LocalPaths | None = None,
    keychain: Keychain | None = None,
    site_client_factory: Callable[[str, str], SiteClient] = SiteClient,
    runner: Runner = subprocess.run,
) -> list[str]:
    """Builds a human-readable status report that never includes the token."""
    local = paths or LocalPaths.for_user()
    config = load_config(local.config_file)
    installed = local.executable.is_file() and os.access(local.executable, os.X_OK)
    lines = [
        f"Installation: {'installed' if installed else 'not installed'} ({local.executable})",
        f"Service: {service_state(local.launch_agent, runner=runner)}",
        f"Log: {local.log_file}",
    ]
    if not config:
        lines.extend(
            [
                "Site: not configured",
                "Worker: not configured",
                "Model: not configured",
                "Speaker labels: not configured",
                "Credential: missing",
            ]
        )
        return lines
    lines.extend(
        [
            f"Site: {config.site}",
            f"Worker: {config.name}",
            f"Model: {config.model}",
            f"Speaker labels: {config.diarizer or 'off'}",
        ]
    )
    wallet = keychain or Keychain()
    try:
        token = wallet.get()
    except KeychainError:
        lines.append("Credential: unavailable")
        return lines
    if not token:
        lines.append("Credential: missing")
        return lines
    try:
        identity = site_client_factory(config.site, token).status()
        lines.append(f"Credential: valid ({identity.name})")
    except WorkerRevoked:
        lines.append("Credential: revoked — run `omp-transcribe setup` to reauthorize")
    except SiteError:
        lines.append("Credential: stored (couldn't reach the site to verify)")
    return lines


def show_logs(
    *,
    paths: LocalPaths | None = None,
    follow: bool = False,
    out: TextIO | None = None,
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    """Prints the persistent worker log, optionally following new lines."""
    local = paths or LocalPaths.for_user()
    target = out or sys.stdout
    if not local.log_file.exists():
        target.write(f"No log file yet at {local.log_file}\n")
        return
    with local.log_file.open(encoding="utf-8", errors="replace") as handle:
        while True:
            line = handle.readline()
            if line:
                target.write(line)
                target.flush()
                continue
            if not follow:
                return
            sleep(0.5)


def uninstall_worker(
    *,
    paths: LocalPaths | None = None,
    keychain: Keychain | None = None,
    runner: Runner = subprocess.run,
) -> list[str]:
    """Stops and removes the agent, installed files, config, and Keychain item."""
    local = paths or LocalPaths.for_user()
    wallet = keychain or Keychain()
    removed: list[str] = []
    if stop_agent(runner=runner):
        removed.append("stopped the LaunchAgent")
    if local.launch_agent.exists():
        local.launch_agent.unlink()
        removed.append(f"removed {local.launch_agent}")
    if local.app_dir.exists():
        remove_install(local)
        removed.append(f"removed {local.app_dir}")
    if wallet.delete():
        removed.append("removed the Keychain credential")
    if not removed:
        removed.append("nothing was installed")
    return removed


__all__ = [
    "SetupError",
    "SetupResult",
    "show_logs",
    "setup_worker",
    "status_report",
    "uninstall_worker",
]
