"""Runs a system on a meeting under the shared-Mac rules and writes the common output format."""

from __future__ import annotations

import datetime
import json
import tempfile
from dataclasses import asdict, replace
from pathlib import Path
from typing import Any

from omp_eval import safety
from omp_eval.audio import MeetingAudio
from omp_eval.formats import Turn, Word, read_rttm, read_words, write_json, write_rttm, write_words
from omp_eval.merge import assign_speakers, speaker_lines, trial_rows, worker_rows
from omp_eval.systems import Output, System


def _naive(moment: datetime.datetime) -> datetime.datetime:
    return moment.astimezone().replace(tzinfo=None)


def write_output(output: Output, meeting: str, folder: Path) -> list[str]:
    """Writes words.json, speakers.rttm, lines.json and trial.json as the output allows."""
    written: list[str] = []
    folder.mkdir(parents=True, exist_ok=True)
    if output.words is not None:
        write_words(output.words, folder / "words.json")
        written.append("words.json")
    if output.turns is not None:
        write_rttm(output.turns, meeting, folder / "speakers.rttm")
        written.append("speakers.rttm")
    if output.words is not None:
        has_speakers = any(w.speaker is not None for w in output.words)
        if has_speakers:
            lines = speaker_lines(output.words)
            write_json(worker_rows(lines), folder / "lines.json")
            write_json(trial_rows(lines), folder / "trial.json")
            written += ["lines.json", "trial.json"]
        elif output.worker_lines is not None:
            rows = [[round(start * 1000), text] for start, text in output.worker_lines]
            write_json(rows, folder / "lines.json")
            written.append("lines.json")
    if output.raw is not None:
        write_json(output.raw, folder / "raw.json")
        written.append("raw.json")
    return written


def run_system(
    system: System,
    audio: MeetingAudio,
    work: Path,
    folder: Path,
    *,
    wait: bool = False,
    check_memory: bool = True,
    worker_log: Path | None = None,
) -> dict[str, Any]:
    """Runs one system on one meeting holding the model lock, then writes outputs and run.json."""
    info = system.info()
    with safety.model_lock(work, f"{system.name} on {audio.meeting.id}", wait=wait):
        memory_before = safety.require_normal_memory() if check_memory else None
        log = worker_log or safety.worker_log()
        started = datetime.datetime.now().astimezone()
        busy_before = safety.worker_activity(log, _naive(started), _naive(started)).busy_at_start
        clock = safety.wall_clock()
        with tempfile.TemporaryDirectory(prefix="omp-eval-") as scratch:
            output = system.run(audio, Path(scratch))
        wall = safety.wall_clock() - clock
        finished = datetime.datetime.now().astimezone()
        peak = safety.peak_memory()
    activity = safety.worker_activity(log, _naive(started), _naive(finished))
    written = write_output(output, audio.meeting.id, folder)
    record: dict[str, Any] = {
        "system": system.name,
        "kind": system.kind,
        "meeting": audio.meeting.id,
        "model": {"repo": info.repo, "revision": info.revision},
        "settings": info.settings,
        "machine": safety.machine(),
        "started_at": started.isoformat(timespec="seconds"),
        "finished_at": finished.isoformat(timespec="seconds"),
        "audio_seconds": round(audio.seconds, 3),
        "wall_seconds": round(wall, 3),
        "rtf": round(wall / audio.seconds, 5) if audio.seconds else None,
        "peak_memory": peak,
        "memory_before": memory_before,
        "worker_overlap": busy_before or activity.overlapped,
        "worker_log_lines": activity.job_lines[:20],
        "speakers": len({t.speaker for t in output.turns}) if output.turns is not None else None,
        "files": written,
    }
    write_json(record, folder / "run.json")
    return record


def read_run(folder: Path) -> dict[str, Any]:
    """A run's run.json."""
    return json.loads((folder / "run.json").read_text())


def read_outputs(folder: Path, meeting: str) -> tuple[list[Word] | None, list[Turn] | None]:
    """A run's words and turns, whichever it has."""
    words = read_words(folder / "words.json") if (folder / "words.json").exists() else None
    turns = None
    if (folder / "speakers.rttm").exists():
        turns = read_rttm(folder / "speakers.rttm").get(meeting, [])
    return words, turns


def recheck_words(words: list[Word], turns: list[Turn], wav: Path) -> list[Word]:
    """The worker's second look at short remarks and votes, on labeled words."""
    from omp_transcribe.recheck import recheck_speakers
    from omp_transcribe.speakers import Diarizer

    labels = recheck_speakers(
        [asdict(w) for w in words],
        [w.speaker for w in words],
        turns,
        Diarizer().voice_embedder(wav),
    )
    return [replace(w, speaker=label) for w, label in zip(words, labels, strict=True)]


def merge_runs(
    words_dir: Path,
    speakers_dir: Path,
    folder: Path,
    name: str,
    meeting: str,
    *,
    recheck_wav: Path | None = None,
) -> dict[str, Any]:
    """Combines a transcriber's words with a diarizer's turns into one system's output.

    With `recheck_wav`, short remarks and votes are then checked by voice, as
    the worker does.
    """
    words, _ = read_outputs(words_dir, meeting)
    _, turns = read_outputs(speakers_dir, meeting)
    if words is None:
        raise FileNotFoundError(f"{words_dir} has no words.json")
    if turns is None:
        raise FileNotFoundError(f"{speakers_dir} has no speakers.rttm")
    labeled = assign_speakers(words, turns)
    clock = safety.wall_clock()
    if recheck_wav is not None:
        labeled = recheck_words(labeled, turns, recheck_wav)
    recheck_seconds = safety.wall_clock() - clock if recheck_wav is not None else 0.0
    written = write_output(Output(words=labeled, turns=turns), meeting, folder)
    parts = [read_run(words_dir), read_run(speakers_dir)]
    wall = sum(p["wall_seconds"] for p in parts) + recheck_seconds
    audio_seconds = parts[0]["audio_seconds"]
    peaks = [p["peak_memory"].get("footprint_bytes") for p in parts]
    record: dict[str, Any] = {
        "system": name,
        "kind": "merged",
        "meeting": meeting,
        "components": parts,
        "machine": parts[0]["machine"],
        "audio_seconds": audio_seconds,
        "wall_seconds": round(wall, 3),
        "rtf": round(wall / audio_seconds, 5) if audio_seconds else None,
        # The two models run one after the other, so the pipeline's peak is the larger.
        "peak_memory": {"footprint_bytes": max((p for p in peaks if p), default=None)},
        "worker_overlap": any(p["worker_overlap"] for p in parts),
        "speakers": len({t.speaker for t in turns}),
        "files": written,
    }
    write_json(record, folder / "run.json")
    return record
