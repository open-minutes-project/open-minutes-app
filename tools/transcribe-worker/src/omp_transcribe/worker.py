"""The foreground transcription loop and the site's worker protocol."""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.request
import wave
from collections.abc import Callable
from pathlib import Path
from typing import Any, TextIO

from omp_transcribe.config import USER_AGENT
from omp_transcribe.site import LostJob, SiteClient, SiteError, WorkerRevoked

# A pause this long, in seconds, starts a new line; so does a sentence end or
# a long line. Matches wordsToLines in workers/ingest/src/engines.ts.
PAUSE_SECONDS = 1.2
MAX_LINE_WORDS = 40
SENTENCE_END = re.compile(r"[.?!][\"')\]]?$")
YOUTUBE_VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def log(message: str, *, stream: TextIO | None = None) -> None:
    """Writes a timestamped worker log line."""
    print(time.strftime("%Y-%m-%d %H:%M:%S"), message, file=stream or sys.stdout, flush=True)


def download(url: str, path: Path) -> None:
    """Downloads a recording's audio into the per-job temporary directory."""
    request = urllib.request.Request(url, headers={"user-agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=300) as response, path.open("wb") as out:
        shutil.copyfileobj(response, out, 1024 * 1024)


def youtube_watch_url(video_id: str) -> str:
    """Returns the canonical URL for one valid public-video identifier."""
    if not YOUTUBE_VIDEO_ID.fullmatch(video_id):
        raise ValueError("The claimed job has an invalid YouTube video ID")
    return f"https://www.youtube.com/watch?v={video_id}"


def fetch_youtube(video_id: str, folder: Path) -> Path:
    """Fetches one public YouTube video's audio into a job's temporary directory."""
    url = youtube_watch_url(video_id)
    template = folder / "youtube.%(ext)s"
    command = [
        sys.executable,
        "-m",
        "yt_dlp",
        "--ignore-config",
        "--no-playlist",
        "--no-progress",
        "--format",
        "bestaudio/best",
        "--output",
        str(template),
        url,
    ]
    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError as error:
        raise RuntimeError(f"Couldn't start yt-dlp: {error}") from error
    if result.returncode != 0:
        lines = (result.stderr or result.stdout or "").strip().splitlines()
        detail = lines[-1].removeprefix("ERROR: ").strip() if lines else ""
        raise RuntimeError(detail or "yt-dlp refused the video")
    media = [
        path
        for path in folder.glob("youtube.*")
        if path.is_file() and not path.name.endswith((".part", ".ytdl"))
    ]
    if len(media) != 1:
        raise RuntimeError("yt-dlp did not produce one audio file")
    return media[0]


def split_audio(source: Path, folder: Path, chunk_seconds: int) -> list[tuple[Path, float]]:
    """Converts audio to 16 kHz mono WAV chunks; returns each with its start in seconds."""
    if chunk_seconds <= 0:
        raise ValueError("chunk_seconds must be positive")
    ffmpeg = os.environ.get("OMP_FFMPEG") or shutil.which("ffmpeg") or "ffmpeg"
    pattern = folder / "chunk-%04d.wav"
    subprocess.run(
        [
            ffmpeg,
            "-nostdin",
            "-loglevel",
            "error",
            "-i",
            str(source),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "segment",
            "-segment_time",
            str(chunk_seconds),
            str(pattern),
        ],
        check=True,
    )
    chunks: list[tuple[Path, float]] = []
    offset = 0.0
    for path in sorted(folder.glob("chunk-*.wav")):
        chunks.append((path, offset))
        with wave.open(str(path)) as audio:
            offset += audio.getnframes() / audio.getframerate()
    return chunks


def words_to_lines(words: list[dict[str, Any]]) -> list[tuple[float, str]]:
    """Turns word timestamps into readable lines."""
    lines: list[tuple[float, str]] = []
    current: list[str] = []
    start = end = 0.0
    for word_data in words:
        word = str(word_data.get("word", "")).strip()
        if not word:
            continue
        word_start = float(word_data.get("start", end))
        word_end = float(word_data.get("end", end))
        if current and (
            word_start - end >= PAUSE_SECONDS
            or len(current) >= MAX_LINE_WORDS
            or (SENTENCE_END.search(current[-1]) and len(current) >= 4)
        ):
            lines.append((start, " ".join(current)))
            current = []
        if not current:
            start = word_start
        current.append(word)
        end = word_end
    if current:
        lines.append((start, " ".join(current)))
    return lines


def field(item: Any, name: str, default: Any = None) -> Any:
    """Reads a model result field whether it is a mapping or an object."""
    return item.get(name, default) if isinstance(item, dict) else getattr(item, name, default)


def result_lines(result: Any) -> list[tuple[float, str]]:
    """Extracts lines from mlx-audio's result using words, segments, or plain text."""
    segments = field(result, "segments") or []
    words = [word for segment in segments for word in (field(segment, "words") or [])]
    if words:
        return words_to_lines(
            [word if isinstance(word, dict) else vars(word) for word in words]
        )
    lines = [
        (float(field(segment, "start", 0) or 0), str(field(segment, "text", "")).strip())
        for segment in segments
    ]
    lines = [line for line in lines if line[1]]
    if lines:
        return lines
    text = str(field(result, "text", "") or "").strip()
    return [(0.0, text)] if text else []


class Engine:
    """The local speech model, loaded once and reused across jobs."""

    def __init__(self, model: str) -> None:
        self.name = model
        self.model: Any = None

    def transcribe(self, path: Path, language: str) -> list[tuple[float, str]]:
        """Transcribes one audio chunk, returning timestamped lines."""
        if self.name == "test-echo":  # For testing the protocol without a model.
            return [(0.0, f"Test transcript of {path.name}.")]
        if self.model is None:
            try:
                from mlx_audio.stt import load
            except ImportError as error:
                raise RuntimeError(
                    "mlx-audio is missing; rerun `omp-transcribe setup`"
                ) from error
            log(f"Loading {self.name} (downloaded on first use)")
            self.model = load(self.name)
        result = self.model.generate(
            str(path),
            language=language,
            transcript_mode="verbatim",
            word_timestamps=True,
        )
        return result_lines(result)


def keep_awake() -> subprocess.Popen[bytes] | None:
    """Stops a Mac from idle-sleeping while a job runs."""
    if sys.platform != "darwin" or not shutil.which("caffeinate"):
        return None
    return subprocess.Popen(["caffeinate", "-i", "-w", str(os.getpid())])


def run_job(
    site: SiteClient,
    engine: Engine,
    job: dict[str, Any],
    chunk_seconds: int,
    *,
    log_fn: Callable[[str], None] = log,
) -> None:
    """Downloads, transcribes, heartbeats, and saves one claimed job."""
    job_id = str(job["id"])
    source = job.get("audioSource", "archive")
    if source == "archive":
        audio_url = job.get("audioUrl")
        if not isinstance(audio_url, str) or not audio_url:
            raise ValueError("The claimed Archive job has no audio URL")
        log_fn(
            f"Job {job_id}: {float(job['audioSeconds']) / 3600:.1f} h of audio from {audio_url}"
        )
    elif source == "youtube":
        canonical = youtube_watch_url(job_id)
        if job.get("sourceUrl") != canonical:
            raise ValueError("The claimed YouTube source URL is not canonical")
        log_fn(f"Job {job_id}: public YouTube video {job_id}")
    else:
        raise ValueError("The claimed job has an unsupported audio source")
    with tempfile.TemporaryDirectory(prefix="omp-transcribe-") as tmp:
        folder = Path(tmp)
        if source == "youtube":
            media = fetch_youtube(job_id, folder)
        else:
            media = folder / "audio"
            download(str(job["audioUrl"]), media)
        chunks = split_audio(media, folder, chunk_seconds)
        media.unlink()
        lines: list[dict[str, Any]] = []
        for index, (path, offset) in enumerate(chunks, 1):
            started = time.monotonic()
            for start, text in engine.transcribe(path, str(job.get("language", "en"))):
                lines.append({"start": round((offset + start) * 1000), "text": text})
            path.unlink()
            log_fn(
                f"Job {job_id}: chunk {index}/{len(chunks)} in {time.monotonic() - started:.0f} s"
            )
            site.heartbeat(job_id)
    answer = site.result(job_id, engine.name, lines)
    meetings = answer.get("meetings", 0) if isinstance(answer, dict) else 0
    log_fn(f"Job {job_id}: saved {len(lines)} lines to {meetings} meetings")


def _revoked_message() -> str:
    return (
        "The worker credential was revoked or is no longer valid. "
        "Run `omp-transcribe setup` on this computer to authorize it again."
    )


def run_worker(
    site: SiteClient,
    engine: Engine,
    *,
    chunk_minutes: int = 10,
    idle_minutes: float = 10,
    once: bool = False,
    sleep: Callable[[float], None] = time.sleep,
    keep_awake_fn: Callable[[], subprocess.Popen[bytes] | None] = keep_awake,
    log_fn: Callable[[str], None] = log,
) -> int:
    """Runs the foreground worker loop until stopped, one job, or revocation."""
    log_fn(f"Worker started: {site.base}, model {engine.name}")
    while True:
        try:
            job = site.claim()
        except WorkerRevoked:
            log_fn(_revoked_message())
            return 0
        except SiteError as error:
            log_fn(f"Couldn't reach the site: {error}")
            job = None
        except KeyboardInterrupt:
            log_fn("Stopped. The job goes back to the queue within an hour.")
            return 130
        if job is None:
            if once:
                return 0
            try:
                sleep(idle_minutes * 60)
            except KeyboardInterrupt:
                log_fn("Stopped. The job goes back to the queue within an hour.")
                return 130
            continue

        awake = keep_awake_fn()
        revoked = False
        try:
            run_job(site, engine, job, chunk_minutes * 60, log_fn=log_fn)
        except WorkerRevoked:
            log_fn(_revoked_message())
            revoked = True
        except LostJob as error:
            log_fn(f"Job {job['id']}: no longer ours ({error})")
        except KeyboardInterrupt:
            log_fn("Stopped. The job goes back to the queue within an hour.")
            return 130
        except Exception as error:  # Report any failure, then carry on.
            traceback.print_exc()
            try:
                site.fail(str(job["id"]), f"{type(error).__name__}: {error}")
            except WorkerRevoked:
                log_fn(_revoked_message())
                revoked = True
            except Exception as report_error:
                log_fn(f"Couldn't report the failure: {report_error}")
        finally:
            if awake:
                awake.terminate()
        if revoked or once:
            return 0
