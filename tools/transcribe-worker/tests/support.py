"""Shared fakes for unit tests; no network, browser, launchctl, or Keychain calls."""

from __future__ import annotations

import io
import json
import subprocess
import urllib.error
from email.message import Message
from pathlib import Path
from typing import Any

from omp_transcribe.config import LocalPaths


class FakeResponse:
    """The small subset of urllib's response object used by the worker."""

    def __init__(self, payload: Any, status: int = 200) -> None:
        self.status = status
        self._body = json.dumps(payload).encode("utf-8") if payload is not None else b""

    def read(self) -> bytes:
        return self._body

    def __enter__(self) -> FakeResponse:
        return self

    def __exit__(self, *_args: object) -> None:
        return None


def http_error(
    status: int,
    code: str,
    description: str = "",
    url: str = "https://openminutesproject.org/api/auth/device/token",
) -> urllib.error.HTTPError:
    """Builds an HTTPError with an OAuth JSON body."""
    body = json.dumps({"error": code, "error_description": description}).encode("utf-8")
    return urllib.error.HTTPError(url, status, code, Message(), io.BytesIO(body))


def install_runner(
    paths: LocalPaths,
    *,
    bootout_code: int = 0,
    print_state: str | None = "state = running",
) -> tuple[Any, list[list[str]]]:
    """Fakes uv and launchctl, creating the expected console script for installs."""
    calls: list[list[str]] = []

    def runner(command: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        calls.append(command)
        if "venv" in command and "--clear" in command:
            paths.executable.parent.mkdir(parents=True, exist_ok=True)
            paths.executable.write_text("#!/bin/sh\n", encoding="utf-8")
            paths.executable.chmod(0o755)
            return subprocess.CompletedProcess(command, 0, "", "")
        if command[:2] == ["launchctl", "bootout"]:
            return subprocess.CompletedProcess(command, bootout_code, "", "")
        if command[:2] == ["launchctl", "print"]:
            if print_state is None:
                return subprocess.CompletedProcess(command, 3, "", "not loaded")
            return subprocess.CompletedProcess(command, 0, print_state, "")
        return subprocess.CompletedProcess(command, 0, "", "")

    return runner, calls


def write_executable(paths: LocalPaths) -> None:
    """Creates a placeholder installed command for status/setup tests."""
    paths.executable.parent.mkdir(parents=True, exist_ok=True)
    paths.executable.write_text("#!/bin/sh\n", encoding="utf-8")
    paths.executable.chmod(0o755)


