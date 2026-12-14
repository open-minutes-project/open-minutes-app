from __future__ import annotations

import plistlib
import subprocess
from pathlib import Path

import pytest

from omp_transcribe.config import LABEL, LocalPaths
from omp_transcribe.install import (
    PreflightError,
    Prerequisites,
    check_prerequisites,
    render_plist,
    restart_agent,
    service_state,
    start_agent,
    stop_agent,
    write_plist,
)
from tests.support import install_runner


def test_preflight_names_every_missing_prerequisite() -> None:
    with pytest.raises(PreflightError) as caught:
        check_prerequisites(
            system="Linux",
            machine="x86_64",
            which=lambda _name: None,
        )
    message = str(caught.value)
    assert "Apple Silicon" in message
    assert "install uv" in message
    assert "install ffmpeg" in message


def test_preflight_resolves_uv_and_ffmpeg_absolutely() -> None:
    tools = {"uv": "/opt/homebrew/bin/uv", "ffmpeg": "/opt/homebrew/bin/ffmpeg"}
    prerequisites = check_prerequisites(
        system="Darwin",
        machine="arm64",
        which=tools.get,
    )
    assert prerequisites.uv.is_absolute()
    assert prerequisites.ffmpeg.is_absolute()


def test_plist_has_stable_absolute_paths_and_safe_restart_policy(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    executable = paths.executable
    ffmpeg = Path("/opt/homebrew/bin/ffmpeg")
    contents = render_plist(executable, paths, ffmpeg)
    payload = plistlib.loads(contents)

    assert payload["Label"] == LABEL
    assert payload["ProgramArguments"] == [str(executable.resolve()), "run"]
    assert all(Path(arg).is_absolute() for arg in payload["ProgramArguments"][:1])
    assert payload["RunAtLoad"] is True
    assert payload["KeepAlive"] == {"SuccessfulExit": False}
    assert payload["StandardOutPath"] == str(paths.log_file)
    assert payload["StandardErrorPath"] == str(paths.log_file)
    assert str(paths.log_file).startswith(str(tmp_path / "Library" / "Logs" / "OpenMinutes"))
    assert str(ffmpeg.parent) in payload["EnvironmentVariables"]["PATH"]
    assert payload["EnvironmentVariables"]["OMP_FFMPEG"] == str(ffmpeg)
    assert b"omtw_" not in contents
    assert str(tmp_path / "Library" / "Application Support") in str(payload["WorkingDirectory"])


def test_install_uses_stable_venv_and_installs_mlx_audio(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    runner, calls = install_runner(paths)
    prerequisites = Prerequisites(
        uv=Path("/opt/homebrew/bin/uv"),
        ffmpeg=Path("/opt/homebrew/bin/ffmpeg"),
    )

    from omp_transcribe.install import install_worker

    result = install_worker(
        paths,
        prerequisites,
        source="/repo/tools/transcribe-worker",
        runner=runner,
    )
    assert result == paths.executable.resolve()
    assert calls[0] == [
        "/opt/homebrew/bin/uv",
        "venv",
        "--clear",
        str(paths.venv_dir),
    ]
    assert calls[1][1:4] == ["pip", "install", "--python"]
    assert calls[1][-2:] == ["--reinstall", "/repo/tools/transcribe-worker"]
    assert calls[2][-1] == "mlx-audio>=0.6.10"
    assert paths.app_dir.is_relative_to(tmp_path)
    assert ".cache" not in str(paths.venv_dir)


def test_launchctl_uses_bootstrap_and_bootout(tmp_path: Path) -> None:
    calls: list[list[str]] = []

    def runner(command: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        calls.append(command)
        return subprocess.CompletedProcess(command, 0, "", "")

    plist = tmp_path / "worker.plist"
    plist.write_text("plist", encoding="utf-8")
    restart_agent(plist, uid=501, runner=runner)
    assert calls == [
        ["launchctl", "bootout", f"gui/501/{LABEL}"],
        ["launchctl", "bootstrap", "gui/501", str(plist)],
    ]
    flattened = " ".join(item for call in calls for item in call)
    assert " load " not in f" {flattened} "
    assert " unload " not in f" {flattened} "
    assert stop_agent(uid=501, runner=runner) is True
    start_agent(plist, uid=501, runner=runner)


def test_service_state_reads_launchctl_print(tmp_path: Path) -> None:
    plist = tmp_path / "worker.plist"
    assert service_state(plist, uid=501, runner=subprocess.run) == "not installed"
    plist.write_text("plist", encoding="utf-8")

    def running(command: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(
            command,
            0,
            "gui/501/org.openminutesproject.transcribe-worker = {\n\tstate = running\n}\n",
            "",
        )

    assert service_state(plist, uid=501, runner=running) == "loaded, running"


def test_write_plist_replaces_atomically(tmp_path: Path) -> None:
    plist = tmp_path / "nested" / "worker.plist"
    write_plist(plist, b"first")
    write_plist(plist, b"second")
    assert plist.read_bytes() == b"second"
    assert list(plist.parent.glob(".omp-plist-*")) == []

