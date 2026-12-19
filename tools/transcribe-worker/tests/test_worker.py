from __future__ import annotations

import json
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any

import pytest
from yt_dlp.options import parseOpts

from omp_transcribe.site import LostJob, SiteClient, SiteError, WorkerIdentity, WorkerRevoked
from omp_transcribe.worker import Engine, run_worker, words_to_lines
from tests.support import FakeResponse, http_error


def test_site_client_uses_bearer_token_for_status_jobs_and_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[urllib.request.Request] = []
    outcomes: list[Any] = [
        FakeResponse({"id": "worker_1", "name": "Hunter's Mac"}),
        FakeResponse(None, status=204),
        FakeResponse({"id": "job_1", "audioUrl": "https://archive.org/a", "audioSeconds": 60}),
        FakeResponse({"leaseUntil": "2026-12-14T20:00:00Z"}),
        FakeResponse({"meetings": 2}),
    ]

    def fake_urlopen(request: urllib.request.Request, timeout: int) -> FakeResponse:
        seen.append(request)
        outcome = outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    client = SiteClient("https://openminutesproject.org", "omtw_secret-token")
    assert client.status() == WorkerIdentity("worker_1", "Hunter's Mac")
    assert client.claim() is None
    job = client.claim()
    assert job and job["id"] == "job_1"
    client.heartbeat("job_1")
    assert client.result("job_1", "test-echo", [{"start": 0, "text": "Hello"}]) == {"meetings": 2}
    assert all(request.get_header("Authorization") == "Bearer omtw_secret-token" for request in seen)
    assert seen[0].get_method() == "GET"
    assert seen[0].full_url == "https://openminutesproject.org/api/transcription-worker/status"
    claim_bodies = [
        json.loads(request.data)
        for request in seen
        if request.get_method() == "POST" and request.full_url.endswith("/jobs/claim")
    ]
    assert claim_bodies == [
        {"capabilities": {"audioSources": ["archive", "youtube"]}},
        {"capabilities": {"audioSources": ["archive", "youtube"]}},
    ]

    def unauthorized(_request: urllib.request.Request, timeout: int) -> FakeResponse:
        raise http_error(401, "unauthorized", "revoked", "https://openminutesproject.org/api/transcription-worker/status")

    monkeypatch.setattr(urllib.request, "urlopen", unauthorized)
    with pytest.raises(WorkerRevoked):
        client.status()


def test_site_client_maps_conflicts_to_lost_job(monkeypatch: pytest.MonkeyPatch) -> None:
    def conflict(_request: urllib.request.Request, timeout: int) -> FakeResponse:
        raise http_error(409, "conflict", "This worker no longer holds the job")

    monkeypatch.setattr(urllib.request, "urlopen", conflict)
    with pytest.raises(LostJob, match="no longer holds"):
        SiteClient("https://openminutesproject.org", "omtw_secret").heartbeat("job_1")


class FakeSite:
    def __init__(self) -> None:
        self.base = "https://openminutesproject.org"
        self.claims: list[Any] = []
        self.heartbeats: list[str] = []
        self.results: list[tuple[str, str, list[dict[str, Any]]]] = []
        self.failures: list[tuple[str, str]] = []
        self.diarizers: list[str | None] = []

    def claim(self) -> dict[str, Any] | None:
        item = self.claims.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    def heartbeat(self, job_id: str) -> None:
        self.heartbeats.append(job_id)
        if len(self.heartbeats) and isinstance(getattr(self, "heartbeat_error", None), Exception):
            raise getattr(self, "heartbeat_error")

    def result(
        self,
        job_id: str,
        model: str,
        lines: list[dict[str, Any]],
        *,
        diarizer: str | None = None,
    ) -> Any:
        self.results.append((job_id, model, lines))
        self.diarizers.append(diarizer)
        return {"meetings": 1}

    def fail(self, job_id: str, error: str) -> None:
        self.failures.append((job_id, error))


class FakeAwake:
    def __init__(self) -> None:
        self.terminated = False

    def terminate(self) -> None:
        self.terminated = True


def test_run_worker_runs_a_job_in_a_temporary_directory_and_keeps_awake(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from omp_transcribe import worker as worker_module

    temp_paths: list[Path] = []

    def fake_download(_url: str, path: Path) -> None:
        path.write_bytes(b"audio")
        temp_paths.append(path)

    def fake_split(source: Path, folder: Path, _seconds: int) -> list[tuple[Path, float]]:
        assert source.read_bytes() == b"audio"
        chunk = folder / "chunk-0001.wav"
        chunk.write_bytes(b"wav")
        return [(chunk, 0.0)]

    monkeypatch.setattr(worker_module, "download", fake_download)
    monkeypatch.setattr(worker_module, "split_audio", fake_split)
    site = FakeSite()
    site.claims = [
        {
            "id": "job_1",
            "audioUrl": "https://archive.org/a",
            "audioSeconds": 3600,
            "language": "en",
        }
    ]
    awake = FakeAwake()
    logs: list[str] = []
    code = run_worker(
        site,  # type: ignore[arg-type]
        Engine("test-echo"),
        once=True,
        keep_awake_fn=lambda: awake,  # type: ignore[arg-type,return-value]
        log_fn=logs.append,
    )
    assert code == 0
    assert site.heartbeats == ["job_1"]
    assert site.results == [
        (
            "job_1",
            "test-echo",
            [{"start": 0, "text": "Test transcript of chunk-0001.wav."}],
        )
    ]
    assert site.failures == []
    assert awake.terminated is True
    assert temp_paths and not temp_paths[0].exists() and not temp_paths[0].parent.exists()


def test_run_worker_fetches_a_public_youtube_job_and_removes_its_media(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from omp_transcribe import worker as worker_module

    temp_paths: list[Path] = []
    fetched: list[tuple[str, Path]] = []

    def fake_fetch(video_id: str, folder: Path) -> Path:
        source = folder / "youtube.webm"
        source.write_bytes(b"audio")
        temp_paths.append(source)
        fetched.append((video_id, folder))
        return source

    def fake_split(source: Path, folder: Path, _seconds: int) -> list[tuple[Path, float]]:
        assert source.read_bytes() == b"audio"
        chunk = folder / "chunk-0001.wav"
        chunk.write_bytes(b"wav")
        return [(chunk, 0.0)]

    monkeypatch.setattr(worker_module, "fetch_youtube", fake_fetch)
    monkeypatch.setattr(worker_module, "split_audio", fake_split)
    monkeypatch.setattr(
        worker_module,
        "download",
        lambda *_args: pytest.fail("YouTube jobs must not use the Archive downloader"),
    )
    site = FakeSite()
    site.claims = [
        {
            "id": "dQw4w9WgXcQ",
            "audioSource": "youtube",
            "sourceUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "audioSeconds": 0,
            "language": "en",
        }
    ]
    logs: list[str] = []
    code = run_worker(
        site,  # type: ignore[arg-type]
        Engine("test-echo"),
        once=True,
        log_fn=logs.append,
    )

    assert code == 0
    assert [video_id for video_id, _ in fetched] == ["dQw4w9WgXcQ"]
    assert site.results == [
        (
            "dQw4w9WgXcQ",
            "test-echo",
            [{"start": 0, "text": "Test transcript of chunk-0001.wav."}],
        )
    ]
    assert temp_paths and not temp_paths[0].exists() and not temp_paths[0].parent.exists()
    assert any("YouTube" in line and "0.0 h" not in line for line in logs)


def test_run_worker_rejects_a_non_canonical_youtube_source_and_cleans_up(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from omp_transcribe import worker as worker_module

    temp_paths: list[Path] = []

    def fake_fetch(_video_id: str, folder: Path) -> Path:
        partial = folder / "youtube.webm.part"
        partial.write_bytes(b"partial")
        temp_paths.append(partial)
        raise RuntimeError("ERROR: Private video")

    monkeypatch.setattr(worker_module, "fetch_youtube", fake_fetch)
    site = FakeSite()
    site.claims = [
        {
            "id": "dQw4w9WgXcQ",
            "audioSource": "youtube",
            "sourceUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123",
            "audioSeconds": 0,
        }
    ]
    run_worker(site, Engine("test-echo"), once=True, log_fn=lambda _line: None)  # type: ignore[arg-type]

    assert site.failures == [
        ("dQw4w9WgXcQ", "ValueError: The claimed YouTube source URL is not canonical")
    ]

    site.claims = [
        {
            "id": "dQw4w9WgXcQ",
            "audioSource": "youtube",
            "sourceUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "audioSeconds": 0,
        }
    ]
    run_worker(site, Engine("test-echo"), once=True, log_fn=lambda _line: None)  # type: ignore[arg-type]
    assert site.failures[-1] == (
        "dQw4w9WgXcQ",
        "RuntimeError: ERROR: Private video",
    )
    assert temp_paths and not temp_paths[0].exists() and not temp_paths[0].parent.exists()


def test_fetch_youtube_uses_only_one_canonical_public_video(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    from omp_transcribe.worker import fetch_youtube

    calls: list[tuple[list[str], dict[str, object]]] = []

    def fake_run(command: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        calls.append((command, _kwargs))
        output = Path(command[command.index("--output") + 1].replace("%(ext)s", "webm"))
        output.write_bytes(b"audio")
        return subprocess.CompletedProcess(command, 0, "", "")

    monkeypatch.setattr(subprocess, "run", fake_run)
    source = fetch_youtube("dQw4w9WgXcQ", tmp_path)
    assert source.read_bytes() == b"audio"
    command, options = calls[0]
    assert command[:3] == [sys.executable, "-m", "yt_dlp"]
    assert "--ignore-config" in command
    assert "--no-playlist" in command
    assert "--fail" not in command
    assert "--no-progress" in command
    assert command[-1] == "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    assert options.get("shell") is None
    parseOpts(command[3:-1])

    for value in (
        "not-an-id",
        "dQw4w9WgXcQ&list=PL123",
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    ):
        with pytest.raises(ValueError):
            fetch_youtube(value, tmp_path)

    def members_only(_command: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess([], 1, "", "ERROR: Members-only content")

    monkeypatch.setattr(subprocess, "run", members_only)
    with pytest.raises(RuntimeError, match="Members-only"):
        fetch_youtube("dQw4w9WgXcQ", tmp_path)


def test_revoked_worker_logs_clearly_and_exits_cleanly() -> None:
    site = FakeSite()
    site.claims = [WorkerRevoked("revoked")]
    sleeps: list[float] = []
    logs: list[str] = []

    code = run_worker(
        site,  # type: ignore[arg-type]
        Engine("test-echo"),
        sleep=sleeps.append,
        log_fn=logs.append,
    )
    assert code == 0
    assert sleeps == []
    assert any("revoked" in line and "omp-transcribe setup" in line for line in logs)


def test_revocation_during_a_job_exits_cleanly_and_terminates_caffeinate(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    site = FakeSite()
    site.heartbeat_error = WorkerRevoked("revoked")
    site.claims = [
        {"id": "job_1", "audioUrl": "https://archive.org/a", "audioSeconds": 60}
    ]
    awake = FakeAwake()
    logs: list[str] = []

    from omp_transcribe import worker as worker_module

    monkeypatch.setattr(
        worker_module,
        "download",
        lambda _url, path: path.write_bytes(b"audio"),
    )

    def fake_split(_source: Path, folder: Path, _seconds: int) -> list[tuple[Path, float]]:
        chunk = folder / "chunk.wav"
        chunk.write_bytes(b"wav")
        return [(chunk, 0.0)]

    monkeypatch.setattr(
        worker_module,
        "split_audio",
        fake_split,
    )
    code = run_worker(
        site,  # type: ignore[arg-type]
        Engine("test-echo"),
        once=True,
        keep_awake_fn=lambda: awake,  # type: ignore[arg-type,return-value]
        log_fn=logs.append,
    )
    assert code == 0
    assert awake.terminated is True
    assert site.failures == []
    assert any("revoked" in line for line in logs)


def test_job_failure_is_reported_and_once_still_exits_cleanly(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from omp_transcribe import worker as worker_module

    def fail_download(_url: str, _path: Path) -> None:
        raise RuntimeError("boom")

    monkeypatch.setattr(worker_module, "download", fail_download)
    site = FakeSite()
    site.claims = [
        {"id": "job_1", "audioUrl": "https://archive.org/a", "audioSeconds": 60}
    ]
    awake = FakeAwake()
    code = run_worker(
        site,  # type: ignore[arg-type]
        Engine("test-echo"),
        once=True,
        keep_awake_fn=lambda: awake,  # type: ignore[arg-type,return-value]
        log_fn=lambda _line: None,
    )
    assert code == 0
    assert site.failures == [("job_1", "RuntimeError: boom")]
    assert awake.terminated is True


def test_network_failure_waits_idle_and_can_stop_on_once() -> None:
    site = FakeSite()
    site.claims = [SiteError("offline")]
    logs: list[str] = []
    code = run_worker(
        site,  # type: ignore[arg-type]
        Engine("test-echo"),
        once=True,
        log_fn=logs.append,
    )
    assert code == 0
    assert any("Couldn't reach the site" in line for line in logs)


def test_idle_wait_and_words_to_lines() -> None:
    site = FakeSite()
    site.claims = [None, WorkerRevoked("revoked")]
    sleeps: list[float] = []
    code = run_worker(
        site,  # type: ignore[arg-type]
        Engine("test-echo"),
        idle_minutes=2,
        sleep=sleeps.append,
        log_fn=lambda _line: None,
    )
    assert code == 0
    assert sleeps == [120.0]
    assert words_to_lines(
        [
            {"word": "Hello", "start": 0.0, "end": 0.4},
            {"word": "world.", "start": 0.5, "end": 1.0},
            {"word": "Next", "start": 3.0, "end": 3.5},
        ]
    ) == [(0.0, "Hello world."), (3.0, "Next")]
