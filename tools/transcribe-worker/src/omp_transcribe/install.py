"""Install the worker executable and manage its macOS LaunchAgent."""

from __future__ import annotations

import os
import platform
import plistlib
import shutil
import subprocess
import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from omp_transcribe.config import LABEL, LocalPaths

REPOSITORY_URL = "https://github.com/open-minutes-project/open-minutes-app.git"
INSTALL_SPEC = (
    "omp-transcribe @ git+"
    f"{REPOSITORY_URL}@main#subdirectory=tools/transcribe-worker"
)

# pyannote's speaker labels, at the versions the trials ran (#147).
SPEAKER_PACKAGES = ["pyannote.audio==4.2.0", "torch==2.16.0"]

Runner = Callable[..., subprocess.CompletedProcess[str]]


class PreflightError(RuntimeError):
    """A prerequisite is missing before local setup has changed anything."""


class InstallError(RuntimeError):
    """The stable installation or LaunchAgent could not be updated."""


@dataclass(frozen=True)
class Prerequisites:
    """Resolved tools the worker needs."""

    uv: Path
    ffmpeg: Path


def check_prerequisites(
    *,
    system: str = platform.system(),
    machine: str = platform.machine(),
    which: Callable[[str], str | None] = shutil.which,
) -> Prerequisites:
    """Checks Apple Silicon, uv, and ffmpeg without writing any local state."""
    problems: list[str] = []
    if system != "Darwin" or machine.lower() not in {"arm64", "aarch64"}:
        problems.append("use an Apple Silicon Mac (M1 or later)")
    uv = which("uv")
    if not uv:
        problems.append("install uv (brew install uv, or https://docs.astral.sh/uv/)")
    ffmpeg = which("ffmpeg")
    if not ffmpeg:
        problems.append("install ffmpeg (brew install ffmpeg)")
    if problems:
        raise PreflightError("Before setting up the worker: " + "; ".join(problems))
    return Prerequisites(
        uv=Path(str(uv)).expanduser().resolve(),
        ffmpeg=Path(str(ffmpeg)).expanduser().resolve(),
    )


def install_source() -> str:
    """Uses the checkout when run there, else the public tools directory on main."""
    override = os.environ.get("OMP_TRANSCRIBE_INSTALL_SOURCE")
    if override:
        return override
    project_root = Path(__file__).resolve().parents[2]
    if (project_root / "pyproject.toml").is_file():
        return str(project_root)
    return INSTALL_SPEC


def _run_checked(
    command: list[str],
    *,
    runner: Runner,
    action: str,
) -> None:
    result = runner(command, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip()[-500:]
        raise InstallError(f"Couldn't {action}{': ' + detail if detail else ''}")


def install_worker(
    paths: LocalPaths,
    prerequisites: Prerequisites,
    *,
    source: str | None = None,
    speakers: bool = False,
    runner: Runner = subprocess.run,
) -> Path:
    """Builds a stable virtual environment outside the checkout and uv caches.

    With `speakers`, it adds pyannote.audio and PyTorch for speaker labels.
    """
    paths.app_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(paths.app_dir, 0o700)
    uv = str(prerequisites.uv)
    _run_checked(
        [uv, "venv", "--clear", str(paths.venv_dir)],
        runner=runner,
        action="create the stable worker environment",
    )
    package = source or install_source()
    _run_checked(
        [
            uv,
            "pip",
            "install",
            "--python",
            str(paths.python),
            "--reinstall",
            package,
        ],
        runner=runner,
        action="install the worker command",
    )
    _run_checked(
        [
            uv,
            "pip",
            "install",
            "--python",
            str(paths.python),
            "--reinstall",
            "mlx-audio>=0.6.10",
        ],
        runner=runner,
        action="install mlx-audio",
    )
    if speakers:
        _run_checked(
            [uv, "pip", "install", "--python", str(paths.python), *SPEAKER_PACKAGES],
            runner=runner,
            action="install pyannote.audio for speaker labels",
        )
    executable = paths.executable
    if not executable.is_file():
        raise InstallError(f"The installed worker command wasn't created at {executable}")
    return executable.resolve()


def _launch_path(paths: LocalPaths, ffmpeg: Path) -> str:
    parts: list[str] = []
    for item in (
        ffmpeg.parent,
        paths.venv_dir / "bin",
        Path("/opt/homebrew/bin"),
        Path("/usr/local/bin"),
        Path("/usr/bin"),
        Path("/bin"),
        Path("/usr/sbin"),
        Path("/sbin"),
    ):
        value = str(item)
        if value not in parts:
            parts.append(value)
    return os.pathsep.join(parts)


def render_plist(executable: Path, paths: LocalPaths, ffmpeg: Path) -> bytes:
    """Renders a LaunchAgent that restarts crashes but not a clean revoked exit."""
    resolved_executable = executable.expanduser().resolve()
    resolved_ffmpeg = ffmpeg.expanduser().resolve()
    payload = {
        "Label": LABEL,
        "ProgramArguments": [str(resolved_executable), "run"],
        "WorkingDirectory": str(paths.app_dir.resolve()),
        "EnvironmentVariables": {
            "PATH": _launch_path(paths, resolved_ffmpeg),
            "PYTHONUNBUFFERED": "1",
            "OMP_FFMPEG": str(resolved_ffmpeg),
        },
        "RunAtLoad": True,
        "KeepAlive": {"SuccessfulExit": False},
        "ThrottleInterval": 30,
        "ProcessType": "Background",
        "StandardOutPath": str(paths.log_file.resolve()),
        "StandardErrorPath": str(paths.log_file.resolve()),
    }
    return plistlib.dumps(payload, fmt=plistlib.FMT_XML, sort_keys=False)


def write_plist(path: Path, contents: bytes) -> None:
    """Atomically installs the LaunchAgent property list."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=".omp-plist-", dir=path.parent)
    temp = Path(name)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(contents)
        os.chmod(temp, 0o644)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def launch_domain(uid: int | None = None) -> str:
    """The user's launchd GUI domain."""
    return f"gui/{os.getuid() if uid is None else uid}"


def service_target(uid: int | None = None) -> str:
    """The full launchd service target for the worker."""
    return f"{launch_domain(uid)}/{LABEL}"


def stop_agent(
    *,
    uid: int | None = None,
    runner: Runner = subprocess.run,
) -> bool:
    """Unloads the worker with modern `launchctl bootout`, if it is loaded."""
    result = runner(
        ["launchctl", "bootout", service_target(uid)],
        capture_output=True,
        text=True,
        check=False,
    )
    return result.returncode == 0


def start_agent(
    plist: Path,
    *,
    uid: int | None = None,
    runner: Runner = subprocess.run,
) -> None:
    """Loads the worker with modern `launchctl bootstrap`."""
    result = runner(
        ["launchctl", "bootstrap", launch_domain(uid), str(plist)],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip()[-500:]
        raise InstallError(
            "Couldn't start the transcription worker with launchctl"
            + (f": {detail}" if detail else "")
        )


def restart_agent(
    plist: Path,
    *,
    uid: int | None = None,
    runner: Runner = subprocess.run,
) -> None:
    """Replaces one loaded worker cleanly: bootout, then bootstrap."""
    stop_agent(uid=uid, runner=runner)
    start_agent(plist, uid=uid, runner=runner)


def service_state(
    plist: Path,
    *,
    uid: int | None = None,
    runner: Runner = subprocess.run,
) -> str:
    """Describes whether the LaunchAgent is installed, loaded, and running."""
    if not plist.exists():
        return "not installed"
    result = runner(
        ["launchctl", "print", service_target(uid)],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        return "installed, not loaded"
    state = "not running"
    for line in (result.stdout or "").splitlines():
        stripped = line.strip()
        if stripped.startswith("state = "):
            state = stripped.removeprefix("state = ").strip() or state
            break
    return f"loaded, {state}"


def remove_install(paths: LocalPaths) -> None:
    """Removes the stable virtual environment and non-secret config."""
    if paths.app_dir.exists():
        shutil.rmtree(paths.app_dir)
