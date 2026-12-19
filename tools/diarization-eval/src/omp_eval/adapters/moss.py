"""MOSS-Transcribe-Diarize, words and speakers from one model (#155).

The weights are OpenMOSS-Team's own repo, converted on load by mlx-audio
0.6.12's `moss_transcribe_diarize` model (its `sanitize`), so no third-party
conversion is involved.

MOSS takes up to 90 minutes per pass, so a recording is cut into windows of
WINDOW_SECONDS that overlap by OVERLAP_SECONDS. Each window numbers its own
speakers ([S01], [S02], …). Window k's speakers are matched to the IDs already
given by comparing who talks when inside the overlap: every (earlier ID, new
speaker) pair is scored by shared talk time, and pairs are taken greedily from
the largest down, each side used once, while the shared time is at least
MIN_MATCH_SECONDS. A new speaker with no match gets a new ID: that can split one
person into two IDs when they don't speak in the overlap, which the
speaker-count and consistency scores show. The two windows are joined at the
middle of the overlap.

MOSS gives a start and end per segment, not per word, so each segment's words
are spread evenly over its span. Word times are therefore approximate; scoring
works on lines and turns, which keep the segment times.
"""

from __future__ import annotations

import re
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from omp_eval.adapters.cohere import hub_revision
from omp_eval.audio import MeetingAudio
from omp_eval.formats import Turn, Word
from omp_eval.systems import ModelInfo, Output, register

MODEL = "OpenMOSS-Team/MOSS-Transcribe-Diarize"
WINDOW_SECONDS = 85 * 60
OVERLAP_SECONDS = 60
MIN_MATCH_SECONDS = 1.0
# Up to about six generated tokens per second of audio, for dense speech and the time markers.
TOKENS_PER_SECOND = 6
SPEAKER_RE = re.compile(r"^\[(S\d+)\]\s*")


@dataclass(frozen=True)
class Segment:
    """One speaker's stretch of text in a window, in that window's own time."""

    start: float
    end: float
    speaker: str
    text: str


def windows(seconds: float, window: float = WINDOW_SECONDS, overlap: float = OVERLAP_SECONDS) -> list[tuple[float, float]]:
    """(start, end) of each window; the last ends at the recording's end."""
    if seconds <= window:
        return [(0.0, seconds)]
    spans: list[tuple[float, float]] = []
    start = 0.0
    while True:
        end = min(start + window, seconds)
        spans.append((start, end))
        if end >= seconds:
            return spans
        start = end - overlap


def parse_segments(raw: Any) -> list[Segment]:
    """mlx-audio's segments ({start, end, text: "[S01] …", speaker_id}) as Segments."""
    out: list[Segment] = []
    for item in raw or []:
        get = item.get if isinstance(item, dict) else lambda k, d=None, i=item: getattr(i, k, d)
        text = str(get("text", "") or "")
        speaker = get("speaker_id")
        match = SPEAKER_RE.match(text)
        if match:
            speaker = speaker or match.group(1)
            text = text[match.end() :]
        if not speaker or not text.strip():
            continue
        out.append(Segment(float(get("start", 0.0)), float(get("end", 0.0)), str(speaker), text.strip()))
    return out


def talk_overlap(a: list[Turn], b: list[Turn], lo: float, hi: float) -> dict[tuple[str, str], float]:
    """Seconds each (a speaker, b speaker) pair talk at the same time within [lo, hi]."""
    shared: dict[tuple[str, str], float] = {}
    for x in a:
        for y in b:
            start = max(x.start, y.start, lo)
            end = min(x.end, y.end, hi)
            if end > start:
                key = (x.speaker, y.speaker)
                shared[key] = shared.get(key, 0.0) + end - start
    return shared


def match_speakers(
    earlier: list[Turn], later: list[Turn], lo: float, hi: float, minimum: float = MIN_MATCH_SECONDS
) -> dict[str, str]:
    """Maps the later window's speakers to earlier IDs by greatest shared talk time in the overlap."""
    shared = talk_overlap(earlier, later, lo, hi)
    used_old: set[str] = set()
    mapping: dict[str, str] = {}
    for (old, new), seconds in sorted(shared.items(), key=lambda kv: (-kv[1], kv[0])):
        if seconds < minimum or old in used_old or new in mapping:
            continue
        mapping[new] = old
        used_old.add(old)
    return mapping


def segment_words(segment: Segment, offset: float, speaker: str) -> list[Word]:
    """A segment's words spread evenly over its span, shifted to the recording's time."""
    tokens = segment.text.split()
    if not tokens:
        return []
    span = max(segment.end - segment.start, 0.0) / len(tokens)
    return [
        Word(
            round(offset + segment.start + i * span, 3),
            round(offset + segment.start + (i + 1) * span, 3),
            token,
            speaker,
        )
        for i, token in enumerate(tokens)
    ]


def join_windows(
    results: list[tuple[float, float, list[Segment]]],
) -> tuple[list[Turn], list[Word], list[dict[str, Any]]]:
    """Joins windows' segments into one recording's turns and words, with one entry per join."""
    turns: list[Turn] = []
    words: list[Word] = []
    joins: list[dict[str, Any]] = []
    next_id = 1
    previous_turns: list[Turn] = []
    cut = 0.0
    for index, (start, end, segments) in enumerate(results):
        local = [Turn(start + s.start, start + s.end, s.speaker) for s in segments]
        if index == 0:
            mapping: dict[str, str] = {}
        else:
            prev_end = results[index - 1][1]
            mapping = match_speakers(previous_turns, local, start, prev_end)
            cut = (start + prev_end) / 2
            joins.append(
                {
                    "at": round(cut, 3),
                    "overlap": [round(start, 3), round(prev_end, 3)],
                    "matched": dict(sorted(mapping.items())),
                    "unmatched": sorted({t.speaker for t in local} - set(mapping)),
                }
            )
            # Drop what the earlier window said after the cut.
            turns = [Turn(t.start, min(t.end, cut), t.speaker) for t in turns if t.start < cut]
            words = [w for w in words if w.start < cut]
        for speaker in sorted({s.speaker for s in segments}):
            if speaker not in mapping:
                mapping[speaker] = f"S{next_id:02d}"
                next_id += 1
        window_turns: list[Turn] = []
        for segment in segments:
            speaker = mapping[segment.speaker]
            turn = Turn(round(start + segment.start, 3), round(start + segment.end, 3), speaker)
            window_turns.append(turn)
            if index > 0 and turn.end <= cut:
                continue
            if index > 0 and turn.start < cut:
                turn = Turn(round(cut, 3), turn.end, speaker)
            turns.append(turn)
            words += [w for w in segment_words(segment, start, speaker) if index == 0 or w.start >= cut]
        previous_turns = window_turns
    return turns, words, joins


def read_window(path: Path, start: float, end: float) -> Any:
    """Float32 samples of [start, end) from a 16 kHz mono 16-bit WAV."""
    import numpy as np

    with wave.open(str(path)) as audio:
        rate = audio.getframerate()
        if audio.getnchannels() != 1 or audio.getsampwidth() != 2 or rate != 16000:
            raise ValueError(f"{path} is not 16 kHz mono 16-bit")
        audio.setpos(int(start * rate))
        frames = audio.readframes(int((end - start) * rate))
    return np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0


class Moss:
    """Joint transcription and diarization in windows of up to 85 minutes."""

    name = "moss"
    kind = "joint"

    def __init__(self) -> None:
        self.model: Any = None

    def info(self) -> ModelInfo:
        settings = {
            "window_seconds": WINDOW_SECONDS,
            "overlap_seconds": OVERLAP_SECONDS,
            "min_match_seconds": MIN_MATCH_SECONDS,
            "max_tokens_per_second": TOKENS_PER_SECOND,
            "temperature": 0.0,
            "weights": "original bf16, converted on load by mlx-audio 0.6.12",
        }
        return ModelInfo(MODEL, hub_revision(MODEL), settings)

    def run(self, audio: MeetingAudio, scratch: Path) -> Output:
        if self.model is None:
            from mlx_audio.stt import load

            self.model = load(MODEL)
        results: list[tuple[float, float, list[Segment]]] = []
        raw_windows: list[dict[str, Any]] = []
        for start, end in windows(audio.seconds):
            samples = read_window(audio.full_wav, start, end)
            result = self.model.generate(samples, max_tokens=int((end - start) * TOKENS_PER_SECOND))
            segments = parse_segments(getattr(result, "segments", None))
            results.append((start, end, segments))
            raw_windows.append(
                {
                    "start": start,
                    "end": end,
                    "text": getattr(result, "text", ""),
                    "generation_tokens": getattr(result, "generation_tokens", None),
                }
            )
        turns, words, joins = join_windows(results)
        return Output(words=words, turns=turns, raw={"windows": raw_windows, "joins": joins})


register("moss")(Moss)
