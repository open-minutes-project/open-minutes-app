from __future__ import annotations

import io
import os
import plistlib
from pathlib import Path

import pytest

from omp_transcribe.config import LocalPaths, WorkerConfig, load_config, save_config
from omp_transcribe.device import DeviceAuthorization, Enrollment
from omp_transcribe.install import Prerequisites
from omp_transcribe.setup import (
    SetupError,
    setup_worker,
    show_logs,
    status_report,
    uninstall_worker,
)
from omp_transcribe.site import SiteError, WorkerIdentity, WorkerRevoked
from tests.support import install_runner, write_executable


class MemoryKeychain:
    def __init__(self, token: str | None = None) -> None:
        self.token = token
        self.set_calls = 0
        self.delete_calls = 0

    def get(self) -> str | None:
        return self.token

    def set(self, token: str) -> None:
        self.token = token
        self.set_calls += 1

    def delete(self) -> bool:
        self.delete_calls += 1
        existed = self.token is not None
        self.token = None
        return existed


class FakeDevice:
    def __init__(self) -> None:
        self.requested: list[str] = []
        self.polled: list[str] = []
        self.enrolled: list[str] = []

    def request_device_code(self) -> DeviceAuthorization:
        self.requested.append("code")
        return DeviceAuthorization(
            device_code="device-secret",
            user_code="ABCD2345",
            verification_uri="https://openminutesproject.org/admin/device",
            verification_uri_complete=(
                "https://openminutesproject.org/admin/device?user_code=ABCD2345"
            ),
            expires_in=600,
            interval=5,
        )

    def poll_for_token(self, *_args: object, **_kwargs: object) -> str:
        self.polled.append("poll")
        return "session-secret"

    def enroll(self, access_token: str, name: str) -> Enrollment:
        assert access_token == "session-secret"
        self.enrolled.append(name)
        return Enrollment(id="worker_new", token="omtw_new-secret")


class FakeSiteClient:
    def __init__(self, result: WorkerIdentity | Exception) -> None:
        self.result = result
        self.status_calls = 0

    def status(self) -> WorkerIdentity:
        self.status_calls += 1
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def prerequisites() -> Prerequisites:
    return Prerequisites(
        uv=Path("/opt/homebrew/bin/uv"),
        ffmpeg=Path("/opt/homebrew/bin/ffmpeg"),
    )


def test_setup_enrolls_once_and_stores_only_worker_token(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    wallet = MemoryKeychain()
    device = FakeDevice()
    runner, calls = install_runner(paths)
    output: list[str] = []
    opened: list[str] = []

    result = setup_worker(
        "https://openminutesproject.org",
        "Hunter's Mac",
        "mlx-community/cohere-transcribe-2.0-8bit",
        paths=paths,
        prerequisites=prerequisites(),
        keychain=wallet,
        device_client=device,
        site_client_factory=lambda _site, _token: FakeSiteClient(
            WorkerIdentity("worker_new", "Hunter's Mac")
        ),
        open_browser=lambda url: opened.append(url) or True,
        echo=output.append,
        runner=runner,
    )

    joined = "\n".join(output)
    assert result.reauthorized is True
    assert wallet.token == "omtw_new-secret"
    assert wallet.set_calls == 1
    assert device.requested == ["code"]
    assert device.polled == ["poll"]
    assert device.enrolled == ["Hunter's Mac"]
    assert opened == ["https://openminutesproject.org/admin/device?user_code=ABCD2345"]
    assert "session-secret" not in joined
    assert "omtw_new-secret" not in joined
    assert "device-secret" not in joined
    config = load_config(paths.config_file)
    assert config == WorkerConfig(
        site="https://openminutesproject.org",
        name="Hunter's Mac",
        model="mlx-community/cohere-transcribe-2.0-8bit",
    )
    payload = plistlib.loads(paths.launch_agent.read_bytes())
    assert payload["ProgramArguments"] == [str(paths.executable.resolve()), "run"]
    assert not any("omtw_" in str(part) for command in calls for part in command)
    assert any(command[:2] == ["launchctl", "bootout"] for command in calls)
    assert any(command[:2] == ["launchctl", "bootstrap"] for command in calls)


def test_setup_is_idempotent_with_a_valid_stored_credential(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    wallet = MemoryKeychain("omtw_existing")
    device = FakeDevice()
    runner, calls = install_runner(paths)
    site = FakeSiteClient(WorkerIdentity("worker_existing", "Existing Mac"))
    output: list[str] = []

    for _run in range(2):
        result = setup_worker(
            "https://openminutesproject.org",
            "Requested New Name",
            "test-echo",
            paths=paths,
            prerequisites=prerequisites(),
            keychain=wallet,
            device_client=device,
            site_client_factory=lambda _site, _token: site,
            open_browser=lambda _url: False,
            echo=output.append,
            runner=runner,
        )
        assert result.reauthorized is False
        assert result.config.name == "Existing Mac"

    assert device.requested == []
    assert device.enrolled == []
    assert wallet.set_calls == 0
    assert site.status_calls == 2
    assert len([c for c in calls if c[:2] == ["launchctl", "bootout"]]) == 2
    assert len([c for c in calls if c[:2] == ["launchctl", "bootstrap"]]) == 2
    assert "omtw_existing" not in "\n".join(output)


def test_setup_reauthorizes_after_revocation_or_lost_credential(tmp_path: Path) -> None:
    for initial_token in ("omtw_revoked", None):
        case_dir = tmp_path / ("revoked" if initial_token else "missing")
        case_dir.mkdir()
        paths = LocalPaths.for_user(case_dir)
        wallet = MemoryKeychain(initial_token)
        device = FakeDevice()
        runner, _calls = install_runner(paths)
        revoked_site = FakeSiteClient(WorkerRevoked("revoked"))

        result = setup_worker(
            "https://openminutesproject.org",
            "Replacement Mac",
            "test-echo",
            paths=paths,
            prerequisites=prerequisites(),
            keychain=wallet,
            device_client=device,
            site_client_factory=lambda _site, _token: revoked_site,
            open_browser=lambda _url: True,
            echo=lambda _line: None,
            runner=runner,
        )

        assert result.reauthorized is True
        assert wallet.token == "omtw_new-secret"
        assert device.enrolled == ["Replacement Mac"]
        assert revoked_site.status_calls == (1 if initial_token else 0)


def test_setup_does_not_change_local_state_when_status_is_unreachable(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    wallet = MemoryKeychain("omtw_existing")
    runner, calls = install_runner(paths)
    with pytest.raises(SetupError, match="Couldn't check"):
        setup_worker(
            "https://openminutesproject.org",
            "Mac",
            "test-echo",
            paths=paths,
            prerequisites=prerequisites(),
            keychain=wallet,
            device_client=FakeDevice(),
            site_client_factory=lambda _site, _token: FakeSiteClient(
                SiteError("offline")
            ),
            echo=lambda _line: None,
            runner=runner,
        )
    assert calls == []
    assert not paths.config_file.exists()
    assert not paths.launch_agent.exists()
    assert wallet.set_calls == 0


def test_status_reports_state_without_revealing_credential(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    write_executable(paths)
    save_config(
        paths.config_file,
        WorkerConfig(
            site="https://openminutesproject.org",
            name="Hunter's Mac",
            model="test-echo",
        ),
    )
    paths.launch_agent.parent.mkdir(parents=True, exist_ok=True)
    paths.launch_agent.write_text("plist", encoding="utf-8")
    runner, _calls = install_runner(paths, print_state="state = running")
    token = "omtw_status-secret"

    lines = status_report(
        paths=paths,
        keychain=MemoryKeychain(token),
        site_client_factory=lambda _site, received: FakeSiteClient(
            WorkerIdentity("worker_1", "Hunter's Mac")
            if received == token
            else SiteError("wrong token")
        ),
        runner=runner,
    )
    report = "\n".join(lines)
    assert "Installation: installed" in report
    assert "Service: loaded, running" in report
    assert "Site: https://openminutesproject.org" in report
    assert "Worker: Hunter's Mac" in report
    assert "Model: test-echo" in report
    assert f"Log: {paths.log_file}" in report
    assert "Credential: valid" in report
    assert token not in report


def test_status_reports_revoked_credential(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    save_config(
        paths.config_file,
        WorkerConfig("https://openminutesproject.org", "Mac", "test-echo"),
    )
    runner, _calls = install_runner(paths)
    lines = status_report(
        paths=paths,
        keychain=MemoryKeychain("omtw_old"),
        site_client_factory=lambda _site, _token: FakeSiteClient(
            WorkerRevoked("revoked")
        ),
        runner=runner,
    )
    assert any("Credential: revoked" in line for line in lines)


def test_logs_can_follow_new_lines(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    paths.log_file.parent.mkdir(parents=True, exist_ok=True)
    paths.log_file.write_text("first\n", encoding="utf-8")
    output = io.StringIO()
    sleeps = 0

    def sleep(_seconds: float) -> None:
        nonlocal sleeps
        sleeps += 1
        if sleeps == 1:
            with paths.log_file.open("a", encoding="utf-8") as handle:
                handle.write("second\n")
            return
        raise StopIteration

    with pytest.raises(StopIteration):
        show_logs(paths=paths, follow=True, out=output, sleep=sleep)
    assert output.getvalue() == "first\nsecond\n"


def test_uninstall_stops_and_removes_local_state_and_credential(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    write_executable(paths)
    save_config(
        paths.config_file,
        WorkerConfig("https://openminutesproject.org", "Mac", "test-echo"),
    )
    paths.launch_agent.parent.mkdir(parents=True, exist_ok=True)
    paths.launch_agent.write_text("plist", encoding="utf-8")
    paths.log_file.parent.mkdir(parents=True, exist_ok=True)
    paths.log_file.write_text("keep logs\n", encoding="utf-8")
    wallet = MemoryKeychain("omtw_secret")
    runner, calls = install_runner(paths)

    removed = uninstall_worker(paths=paths, keychain=wallet, runner=runner)
    assert any("stopped the LaunchAgent" in item for item in removed)
    assert calls[0] == [
        "launchctl",
        "bootout",
        f"gui/{os.getuid()}/org.openminutesproject.transcribe-worker",
    ]
    assert not paths.app_dir.exists()
    assert not paths.config_file.exists()
    assert not paths.launch_agent.exists()
    assert wallet.token is None
    assert paths.log_file.exists()

