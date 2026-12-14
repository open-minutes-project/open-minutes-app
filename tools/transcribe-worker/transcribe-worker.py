# /// script
# requires-python = ">=3.11"
# dependencies = ["mlx-audio>=0.6.10"]
# ///
"""Open Minutes transcription worker.

Asks the site for a transcription job, downloads the recording's audio from
the Internet Archive, transcribes it on this computer with Cohere Transcribe 2
(through mlx-audio, on Apple Silicon), and posts the text back. It only makes
outgoing HTTPS requests: no ports are opened.

    uv run transcribe-worker.py --token omtw_...

See README.md for setup.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.error
import urllib.request
import wave
from pathlib import Path
from typing import Any

USER_AGENT = "OpenMinutesTranscribeWorker/1.0 (+https://openminutesproject.org)"
DEFAULT_SITE = "https://openminutesproject.org"
DEFAULT_MODEL = "mlx-community/cohere-transcribe-2.0-8bit"

# A pause this long, in seconds, starts a new line; so does a sentence end or
# a long line. Matches wordsToLines in workers/ingest/src/engines.ts.
PAUSE_SECONDS = 1.2
MAX_LINE_WORDS = 40
SENTENCE_END = re.compile(r"[.?!][\"')\]]?$")


class LostJob(Exception):
    """The site no longer lets this worker finish the job."""


def log(message: str) -> None:
    print(time.strftime("%Y-%m-%d %H:%M:%S"), message, flush=True)


class Site:
    """The site's worker API."""

    def __init__(self, base: str, token: str) -> None:
        self.base = base.rstrip("/")
        self.token = token

    def post(self, path: str, body: dict[str, Any] | None = None) -> tuple[int, Any]:
        data = json.dumps(body or {}).encode()
        request = urllib.request.Request(
            f"{self.base}/api/transcription-worker{path}",
            data=data,
            method="POST",
            headers={
                "authorization": f"Bearer {self.token}",
                "content-type": "application/json",
                "user-agent": USER_AGENT,
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                text = response.read().decode()
                return response.status, json.loads(text) if text else None
        except urllib.error.HTTPError as error:
            detail = error.read().decode(errors="replace")[:300]
            if error.code == 409:
                raise LostJob(detail) from error
            raise RuntimeError(f"{path} answered {error.code}: {detail}") from error

    def claim(self) -> dict[str, Any] | None:
        status, job = self.post("/jobs/claim")
        return job if status == 200 else None

    def heartbeat(self, job_id: str) -> None:
        self.post(f"/jobs/{job_id}/heartbeat")

    def result(self, job_id: str, model: str, lines: list[dict[str, Any]]) -> Any:
        return self.post(f"/jobs/{job_id}/result", {"model": model, "segments": lines})[1]

    def fail(self, job_id: str, error: str) -> None:
        self.post(f"/jobs/{job_id}/fail", {"error": error[:1000]})


def download(url: str, path: Path) -> None:
    request = urllib.request.Request(url, headers={"user-agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=300) as response, path.open("wb") as out:
        shutil.copyfileobj(response, out, 1024 * 1024)


def split_audio(source: Path, folder: Path, chunk_seconds: int) -> list[tuple[Path, float]]:
    """Converts to 16 kHz mono WAV chunks; returns each with its start in seconds."""
    pattern = folder / "chunk-%04d.wav"
    subprocess.run(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-i", str(source),
         "-ac", "1", "-ar", "16000", "-f", "segment",
         "-segment_time", str(chunk_seconds), str(pattern)],
        check=True,
    )
    chunks: list[tuple[Path, float]] = []
    offset = 0.0
    for path in sorted(folder.glob("chunk-*.wav")):
        chunks.append((path, offset))
        with wave.open(str(path)) as w:
            offset += w.getnframes() / w.getframerate()
    return chunks


def words_to_lines(words: list[dict[str, Any]]) -> list[tuple[float, str]]:
    lines: list[tuple[float, str]] = []
    current: list[str] = []
    start = end = 0.0
    for w in words:
        word = str(w.get("word", "")).strip()
        if not word:
            continue
        w_start, w_end = float(w.get("start", end)), float(w.get("end", end))
        if current and (
            w_start - end >= PAUSE_SECONDS
            or len(current) >= MAX_LINE_WORDS
            or (SENTENCE_END.search(current[-1]) and len(current) >= 4)
        ):
            lines.append((start, " ".join(current)))
            current = []
        if not current:
            start = w_start
        current.append(word)
        end = w_end
    if current:
        lines.append((start, " ".join(current)))
    return lines


def field(item: Any, name: str, default: Any = None) -> Any:
    return item.get(name, default) if isinstance(item, dict) else getattr(item, name, default)


def result_lines(result: Any) -> list[tuple[float, str]]:
    """Lines from mlx-audio's result: from word times, else segments, else text."""
    segments = field(result, "segments") or []
    words = [w for s in segments for w in (field(s, "words") or [])]
    if words:
        return words_to_lines([w if isinstance(w, dict) else vars(w) for w in words])
    lines = [(float(field(s, "start", 0) or 0), str(field(s, "text", "")).strip()) for s in segments]
    lines = [line for line in lines if line[1]]
    if lines:
        return lines
    text = str(field(result, "text", "") or "").strip()
    return [(0.0, text)] if text else []


class Engine:
    """The local model, loaded once."""

    def __init__(self, model: str) -> None:
        self.name = model
        self.model: Any = None

    def transcribe(self, path: Path, language: str) -> list[tuple[float, str]]:
        if self.name == "test-echo":  # For testing the protocol without a model.
            return [(0.0, f"Test transcript of {path.name}.")]
        if self.model is None:
            from mlx_audio.stt import load

            log(f"Loading {self.name} (downloaded on first use)")
            self.model = load(self.name)
        result = self.model.generate(
            str(path), language=language, transcript_mode="verbatim", word_timestamps=True
        )
        return result_lines(result)


def keep_awake() -> subprocess.Popen[bytes] | None:
    """Stops a Mac from idle-sleeping while a job runs."""
    if sys.platform != "darwin" or not shutil.which("caffeinate"):
        return None
    return subprocess.Popen(["caffeinate", "-i", "-w", str(os.getpid())])


def run_job(site: Site, engine: Engine, job: dict[str, Any], chunk_seconds: int) -> None:
    job_id = job["id"]
    log(f"Job {job_id}: {job['audioSeconds'] / 3600:.1f} h of audio from {job['audioUrl']}")
    with tempfile.TemporaryDirectory(prefix="omp-transcribe-") as tmp:
        folder = Path(tmp)
        source = folder / "audio"
        download(job["audioUrl"], source)
        chunks = split_audio(source, folder, chunk_seconds)
        source.unlink()
        lines: list[dict[str, Any]] = []
        for index, (path, offset) in enumerate(chunks, 1):
            started = time.monotonic()
            for start, text in engine.transcribe(path, job.get("language", "en")):
                lines.append({"start": round((offset + start) * 1000), "text": text})
            path.unlink()
            log(f"Job {job_id}: chunk {index}/{len(chunks)} in {time.monotonic() - started:.0f} s")
            site.heartbeat(job_id)
    answer = site.result(job_id, engine.name, lines)
    log(f"Job {job_id}: saved {len(lines)} lines to {answer.get('meetings', 0)} meetings")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--site", default=os.environ.get("OMP_SITE", DEFAULT_SITE))
    parser.add_argument("--token", default=os.environ.get("OMP_WORKER_TOKEN"))
    parser.add_argument("--model", default=os.environ.get("OMP_MODEL", DEFAULT_MODEL))
    parser.add_argument("--chunk-minutes", type=int, default=10)
    parser.add_argument("--idle-minutes", type=float, default=10,
                        help="how long to wait when no job is waiting")
    parser.add_argument("--once", action="store_true", help="do at most one job, then exit")
    args = parser.parse_args()
    if not args.token:
        parser.error("pass --token, or set OMP_WORKER_TOKEN")
    if not shutil.which("ffmpeg"):
        parser.error("ffmpeg is missing: brew install ffmpeg")

    site, engine = Site(args.site, args.token), Engine(args.model)
    log(f"Worker started: {args.site}, model {args.model}")
    while True:
        try:
            job = site.claim()
        except (OSError, RuntimeError) as error:
            log(f"Couldn't reach the site: {error}")
            job = None
        if job is None:
            if args.once:
                return 0
            time.sleep(args.idle_minutes * 60)
            continue
        awake = keep_awake()
        try:
            run_job(site, engine, job, args.chunk_minutes * 60)
        except LostJob as error:
            log(f"Job {job['id']}: no longer ours ({error})")
        except KeyboardInterrupt:
            log("Stopped. The job goes back to the queue within an hour.")
            return 130
        except Exception as error:  # Report any failure, then carry on.
            traceback.print_exc()
            try:
                site.fail(job["id"], f"{type(error).__name__}: {error}")
            except Exception as report_error:
                log(f"Couldn't report the failure: {report_error}")
        finally:
            if awake:
                awake.terminate()
        if args.once:
            return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
