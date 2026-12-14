from __future__ import annotations

import stat
import subprocess
from pathlib import Path

import pytest

from omp_transcribe.config import (
    ConfigError,
    LocalPaths,
    WorkerConfig,
    load_config,
    normalize_site,
    save_config,
    validate_model,
    validate_worker_name,
)
from omp_transcribe.keychain import Keychain, KeychainError


def test_site_validation_allows_https_and_loopback_http_only() -> None:
    assert normalize_site(" https://openminutesproject.org/ ") == "https://openminutesproject.org"
    assert normalize_site("http://localhost:3000") == "http://localhost:3000"
    assert normalize_site("http://127.0.0.1:3000/") == "http://127.0.0.1:3000"
    with pytest.raises(ConfigError, match="HTTPS"):
        normalize_site("http://openminutesproject.org")
    with pytest.raises(ConfigError, match="origin"):
        normalize_site("https://example.org/prefix")


def test_config_is_user_only_and_never_contains_a_token(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    config = WorkerConfig(
        site="https://openminutesproject.org",
        name="Hunter's Mac",
        model="mlx-community/cohere-transcribe-2.0-8bit",
    )
    save_config(paths.config_file, config)

    assert load_config(paths.config_file) == config
    assert stat.S_IMODE(paths.config_file.stat().st_mode) == 0o600
    assert stat.S_IMODE(paths.config_file.parent.stat().st_mode) == 0o700
    text = paths.config_file.read_text(encoding="utf-8")
    assert "token" not in text.lower()
    assert "omtw_" not in text


def test_names_and_models_are_checked_before_setup() -> None:
    assert validate_worker_name("  Hunter's Mac  ") == "Hunter's Mac"
    assert validate_model("test-echo") == "test-echo"
    with pytest.raises(ConfigError, match="80"):
        validate_worker_name("x" * 81)
    with pytest.raises(ConfigError, match="model"):
        validate_model("model with spaces")


def test_keychain_passes_token_only_on_stdin() -> None:
    calls: list[tuple[list[str], dict[str, object]]] = []

    def runner(command: list[str], **kwargs: object) -> subprocess.CompletedProcess[str]:
        calls.append((command, kwargs))
        return subprocess.CompletedProcess(command, 0, "", "")

    worker_token = "omtw_very-secret-value"
    Keychain(runner=runner).set(worker_token)
    command, kwargs = calls[0]
    assert command == [
        "security",
        "add-generic-password",
        "-a",
        "worker-token",
        "-s",
        "org.openminutesproject.transcribe-worker",
        "-U",
        "-w",
    ]
    assert worker_token not in " ".join(command)
    assert kwargs["input"] == f"{worker_token}\n{worker_token}\n"
    assert kwargs["start_new_session"] is True


def test_keychain_missing_item_and_errors() -> None:
    def missing(command: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(command, 44, "", "could not be found")

    assert Keychain(runner=missing).get() is None
    assert Keychain(runner=missing).delete() is False

    def denied(command: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(command, 36, "", "denied")

    with pytest.raises(KeychainError, match="read"):
        Keychain(runner=denied).get()
    with pytest.raises(KeychainError, match="save"):
        Keychain(runner=denied).set("omtw_secret")
