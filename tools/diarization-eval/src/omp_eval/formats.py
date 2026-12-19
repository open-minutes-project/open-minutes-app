"""The common output format every system writes: RTTM speakers, word JSON, SegLST."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any


class FormatError(ValueError):
    """A file isn't in the format it claims."""


@dataclass(frozen=True)
class Turn:
    """One stretch of one speaker's voice, in seconds from the recording's start."""

    start: float
    end: float
    speaker: str


@dataclass(frozen=True)
class Word:
    """One recognized word, with its speaker once known."""

    start: float
    end: float
    word: str
    speaker: str | None = None


def write_rttm(turns: list[Turn], uri: str, path: Path) -> None:
    """Writes speaker turns as RTTM, the format pyannote and NIST scoring use."""
    if any(" " in value for value in (uri, *(t.speaker for t in turns))):
        raise FormatError("RTTM names can't contain spaces")
    lines = [
        f"SPEAKER {uri} 1 {t.start:.3f} {t.end - t.start:.3f} <NA> <NA> {t.speaker} <NA> <NA>\n"
        for t in sorted(turns, key=lambda t: (t.start, t.end, t.speaker))
        if t.end > t.start
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(lines))


def read_rttm(path: Path) -> dict[str, list[Turn]]:
    """Reads an RTTM file into turns per recording."""
    turns: dict[str, list[Turn]] = {}
    for number, line in enumerate(path.read_text().splitlines(), 1):
        if not line.strip() or line.startswith(";;"):
            continue
        fields = line.split()
        if len(fields) < 8 or fields[0] != "SPEAKER":
            raise FormatError(f"{path}:{number}: not an RTTM SPEAKER line")
        try:
            start, duration = float(fields[3]), float(fields[4])
        except ValueError as error:
            raise FormatError(f"{path}:{number}: bad time") from error
        turns.setdefault(fields[1], []).append(Turn(start, start + duration, fields[7]))
    return turns


def write_words(words: list[Word], path: Path) -> None:
    """Writes words as `[{start, end, word, speaker?}]`."""
    rows = []
    for word in words:
        row: dict[str, Any] = {
            "start": round(word.start, 3),
            "end": round(word.end, 3),
            "word": word.word,
        }
        if word.speaker is not None:
            row["speaker"] = word.speaker
        rows.append(row)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rows, ensure_ascii=False, indent=0) + "\n")


def read_words(path: Path) -> list[Word]:
    """Reads a word file written by `write_words`."""
    rows = json.loads(path.read_text())
    if not isinstance(rows, list):
        raise FormatError(f"{path}: expected a list of words")
    try:
        return [
            Word(float(r["start"]), float(r["end"]), str(r["word"]), r.get("speaker"))
            for r in rows
        ]
    except (KeyError, TypeError, ValueError) as error:
        raise FormatError(f"{path}: bad word entry ({error})") from error


def seglst_rows(
    segments: list[tuple[float, float, str, str]], session_id: str
) -> list[dict[str, Any]]:
    """Builds meeteval SegLST rows from (start, end, speaker, words)."""
    return [
        {
            "session_id": session_id,
            "speaker": speaker,
            "start_time": round(start, 3),
            "end_time": round(end, 3),
            "words": words,
        }
        for start, end, speaker, words in sorted(segments, key=lambda s: (s[0], s[1]))
    ]


def write_json(data: Any, path: Path) -> None:
    """Writes pretty JSON, making the folder if needed."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def turn_dicts(turns: list[Turn]) -> list[dict[str, Any]]:
    """Turns as plain dictionaries, for JSON."""
    return [asdict(t) for t in turns]
