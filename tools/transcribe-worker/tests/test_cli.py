from __future__ import annotations

import re
from pathlib import Path

import pytest
from typer.testing import CliRunner

from omp_transcribe import cli
from omp_transcribe.config import LocalPaths, WorkerConfig
from omp_transcribe.install import PreflightError, Prerequisites
from omp_transcribe.setup import SetupResult

runner = CliRunner()
ANSI_ESCAPES = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")


def plain_output(text: str) -> str:
    """Removes terminal color and formatting codes before checking help text."""
    return ANSI_ESCAPES.sub("", text)


def test_setup_with_name_is_non_interactive(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    prerequisites = Prerequisites(Path("/opt/homebrew/bin/uv"), Path("/opt/homebrew/bin/ffmpeg"))
    monkeypatch.setattr(cli, "check_prerequisites", lambda: prerequisites)
    captured: dict[str, object] = {}

    def fake_setup(site: str, name: str, model: str, **kwargs: object) -> SetupResult:
        captured.update(site=site, name=name, model=model, kwargs=kwargs)
        return SetupResult(
            config=WorkerConfig(site=site, name=name, model=model),
            executable=LocalPaths.for_user(tmp_path).executable,
            log_file=LocalPaths.for_user(tmp_path).log_file,
            reauthorized=True,
        )

    monkeypatch.setattr(cli, "setup_worker", fake_setup)
    result = runner.invoke(
        cli.app,
        [
            "setup",
            "--site",
            "https://openminutesproject.org",
            "--name",
            "Studio Mac",
            "--model",
            "test-echo",
        ],
    )
    assert result.exit_code == 0, result.output
    assert "Name this computer" not in result.output
    assert captured["site"] == "https://openminutesproject.org"
    assert captured["name"] == "Studio Mac"
    assert captured["model"] == "test-echo"


def test_setup_prompts_for_name_with_hostname_default(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    prerequisites = Prerequisites(Path("/opt/homebrew/bin/uv"), Path("/opt/homebrew/bin/ffmpeg"))
    monkeypatch.setattr(cli, "check_prerequisites", lambda: prerequisites)
    monkeypatch.setattr(cli.socket, "gethostname", lambda: "studio-mac.local")
    captured: dict[str, str] = {}

    def fake_setup(site: str, name: str, model: str, **_kwargs: object) -> SetupResult:
        captured["name"] = name
        return SetupResult(
            config=WorkerConfig(site=site, name=name, model=model),
            executable=LocalPaths.for_user(tmp_path).executable,
            log_file=LocalPaths.for_user(tmp_path).log_file,
            reauthorized=True,
        )

    monkeypatch.setattr(cli, "setup_worker", fake_setup)
    result = runner.invoke(cli.app, ["setup"], input="\n")
    assert result.exit_code == 0, result.output
    assert "Name this computer" in result.output
    assert captured["name"] == "studio-mac"


def test_setup_preflight_error_changes_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        cli,
        "check_prerequisites",
        lambda: (_ for _ in ()).throw(PreflightError("install ffmpeg (brew install ffmpeg)")),
    )
    called = False

    def should_not_run(*_args: object, **_kwargs: object) -> SetupResult:
        nonlocal called
        called = True
        raise AssertionError("setup should not run after a failed prerequisite check")

    monkeypatch.setattr(cli, "setup_worker", should_not_run)
    result = runner.invoke(cli.app, ["setup", "--name", "Mac"])
    assert result.exit_code == 1
    assert "install ffmpeg" in result.output
    assert called is False


def test_run_exposes_existing_tuning_options_and_no_token_flag() -> None:
    result = runner.invoke(cli.app, ["run", "--help"])
    assert result.exit_code == 0
    output = plain_output(result.output)
    for option in (
        "--site",
        "--model",
        "--once",
        "--chunk-minutes",
        "--idle-minutes",
    ):
        assert option in output
    assert "--token" not in output


def test_all_commands_are_available() -> None:
    result = runner.invoke(cli.app, ["--help"])
    assert result.exit_code == 0
    for command in ("setup", "run", "status", "logs", "uninstall"):
        assert command in plain_output(result.output)
