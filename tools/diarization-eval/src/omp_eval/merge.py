"""Gives each transcribed word a speaker and builds the worker's lines from them."""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Any

from omp_transcribe.worker import words_to_lines

from omp_eval.formats import Turn, Word


@dataclass(frozen=True)
class Line:
    """One transcript line, as the worker would save it, plus its speaker."""

    start: float
    end: float
    text: str
    speaker: str | None


def assign_speakers(words: list[Word], turns: list[Turn]) -> list[Word]:
    """Labels each word with the speaker whose turns cover most of it.

    A word no turn covers keeps the previous word's speaker; words before the
    first covered word take the nearest turn's speaker.
    """
    ordered = sorted(turns, key=lambda t: t.start)
    out: list[Word] = []
    previous: str | None = None
    # Sweep: `active` holds the turns that may still reach the current word.
    active: list[Turn] = []
    upcoming = 0
    for word in sorted(words, key=lambda w: w.start):
        while upcoming < len(ordered) and ordered[upcoming].start <= word.end:
            active.append(ordered[upcoming])
            upcoming += 1
        active = [t for t in active if t.end >= word.start]
        cover: dict[str, float] = {}
        middle = (word.start + word.end) / 2
        for turn in active:
            if word.end > word.start:
                overlap = min(word.end, turn.end) - max(word.start, turn.start)
            else:  # A zero-length word counts if a turn holds its instant.
                overlap = 1.0 if turn.start <= middle < turn.end else 0.0
            if overlap > 0:
                cover[turn.speaker] = cover.get(turn.speaker, 0.0) + overlap
        if cover:
            # Ties go to the speaker named first in sorted order, so runs repeat.
            speaker: str | None = max(sorted(cover), key=lambda s: cover[s])
        elif previous is not None:
            speaker = previous
        elif ordered:
            speaker = min(
                ordered, key=lambda t: max(t.start - middle, middle - t.end, 0.0)
            ).speaker
        else:
            speaker = None
        previous = speaker
        out.append(replace(word, speaker=speaker))
    return out


def _runs(words: list[Word]) -> list[list[Word]]:
    runs: list[list[Word]] = []
    for word in words:
        if runs and runs[-1][-1].speaker == word.speaker:
            runs[-1].append(word)
        else:
            runs.append([word])
    return runs


def speaker_lines(words: list[Word]) -> list[Line]:
    """Builds lines with the worker's `words_to_lines` rules, also breaking at each speaker change."""
    lines: list[Line] = []
    for run in _runs([w for w in words if w.word.strip()]):
        rows: list[dict[str, Any]] = [
            {"start": w.start, "end": w.end, "word": w.word} for w in run
        ]
        index = 0
        for start, text in words_to_lines(rows):
            # Find the words this line used, to learn its end time.
            used: list[str] = []
            while index < len(run) and len(" ".join(used)) < len(text):
                used.append(run[index].word.strip())
                index += 1
            lines.append(Line(start, run[index - 1].end, text, run[0].speaker))
    return lines


def speaker_names(lines: list[Line]) -> dict[str, str]:
    """Numbers system speaker IDs "Speaker 1", "Speaker 2", … in order of first speech."""
    names: dict[str, str] = {}
    for line in lines:
        if line.speaker is not None and line.speaker not in names:
            names[line.speaker] = f"Speaker {len(names) + 1}"
    return names


def worker_rows(lines: list[Line]) -> list[list[Any]]:
    """Rows as `[startMs, text, speaker]`, the stored form plus a speaker."""
    names = speaker_names(lines)
    return [
        [round(line.start * 1000), line.text, names.get(line.speaker or "")]
        for line in lines
    ]


def trial_rows(lines: list[Line]) -> list[list[Any]]:
    """Rows as `[startMs, "Speaker N: text"]`, what the transcript page would show as turns."""
    names = speaker_names(lines)
    return [
        [
            round(line.start * 1000),
            f"{names[line.speaker]}: {line.text}" if line.speaker in names else line.text,
        ]
        for line in lines
    ]
