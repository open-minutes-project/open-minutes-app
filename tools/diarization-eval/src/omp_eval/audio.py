"""Fetches each meeting's audio the way the worker does and makes the WAVs every system reads."""

from __future__ import annotations

import os
import shutil
import subprocess
import wave
from dataclasses import dataclass
from pathlib import Path

from omp_transcribe.worker import download, fetch_youtube, split_audio

from omp_eval.manifest import Excerpt, Meeting
from omp_eval.paths import Paths


@dataclass(frozen=True)
class MeetingAudio:
    """A prepared meeting: its source file and its full-length 16 kHz mono WAV."""

    meeting: Meeting
    source: Path
    full_wav: Path
    seconds: float

    def worker_chunks(self, folder: Path, chunk_seconds: int = 600) -> list[tuple[Path, float]]:
        """The worker's own 10-minute pieces, cut from the source file as it cuts them."""
        folder.mkdir(parents=True, exist_ok=True)
        return split_audio(self.source, folder, chunk_seconds)


def wav_seconds(path: Path) -> float:
    """A WAV file's length."""
    with wave.open(str(path)) as audio:
        return audio.getnframes() / audio.getframerate()


def source_file(folder: Path) -> Path | None:
    """The fetched source in a meeting folder, if any."""
    found = sorted(
        p
        for p in folder.glob("*")
        if p.is_file()
        and (p.name == "source" or p.name.startswith(("youtube.", "zoom.mp4")))
        and not p.name.endswith((".part", ".ytdl"))
    )
    return found[0] if found else None


def fetch(meeting: Meeting, folder: Path) -> Path:
    """Fetches a meeting's audio once, with the worker's own `download` or `fetch_youtube`."""
    folder.mkdir(parents=True, exist_ok=True)
    existing = source_file(folder)
    if existing:
        return existing
    if meeting.audio.kind == "youtube":
        assert meeting.audio.video_id
        return fetch_youtube(meeting.audio.video_id, folder)
    if meeting.audio.kind == "zoom":
        from omp_eval.zoom import fetch_recording

        assert meeting.audio.url
        return fetch_recording(meeting.audio.url, folder)
    assert meeting.audio.url
    target = folder / "source"
    partial = folder / "source.part"
    download(meeting.audio.url, partial)
    partial.rename(target)
    return target


def to_wav(source: Path, target: Path) -> None:
    """Converts to 16 kHz mono WAV with the same ffmpeg settings as the worker's split."""
    ffmpeg = os.environ.get("OMP_FFMPEG") or shutil.which("ffmpeg") or "ffmpeg"
    partial = target.with_suffix(".part.wav")
    subprocess.run(
        [
            ffmpeg,
            "-nostdin",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(source),
            "-ac",
            "1",
            "-ar",
            "16000",
            str(partial),
        ],
        check=True,
    )
    partial.rename(target)


def cut(full_wav: Path, target: Path, start: float, end: float) -> None:
    """Copies [start, end) of a WAV, sample-exact, without re-encoding."""
    with wave.open(str(full_wav)) as audio:
        rate = audio.getframerate()
        total = audio.getnframes()
        first = round(start * rate)
        last = min(round(end * rate), total)
        if first >= last:
            raise ValueError(f"{target.name}: window {start}-{end} s is outside the audio")
        audio.setpos(first)
        frames = audio.readframes(last - first)
        params = audio.getparams()
    target.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(target), "wb") as out:
        out.setparams(params)
        out.writeframes(frames)


def prepare(meeting: Meeting, excerpts: list[Excerpt], paths: Paths) -> MeetingAudio:
    """Fetches, converts and cuts one meeting; skips any step already done."""
    folder = paths.audio_dir(meeting.id)
    source = fetch(meeting, folder)
    full = paths.full_wav(meeting.id)
    if not full.exists():
        to_wav(source, full)
    for excerpt in excerpts:
        target = paths.excerpt_wav(excerpt.id)
        if not target.exists():
            cut(full, target, excerpt.start, excerpt.end)
    return MeetingAudio(meeting, source, full, wav_seconds(full))


def prepared(meeting: Meeting, paths: Paths) -> MeetingAudio:
    """A meeting already prepared, or an error saying to run `prepare`."""
    source = source_file(paths.audio_dir(meeting.id))
    full = paths.full_wav(meeting.id)
    if source is None or not full.exists():
        raise FileNotFoundError(f"{meeting.id} isn't prepared; run `omp-eval prepare {meeting.id}`")
    return MeetingAudio(meeting, source, full, wav_seconds(full))
