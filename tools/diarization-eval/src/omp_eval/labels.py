"""Reads Hunter's Audacity label exports and turns them into scoring references."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from omp_eval.formats import Turn, seglst_rows, write_json, write_rttm

ROLE = re.compile(r"^[a-z]+(?:-[a-z0-9]+)*$")
NUMBER = re.compile(r"^\d+(?:\.\d+)?$")
# Audacity writes a second line, starting with a backslash, for spectral selections.
SPECTRAL = re.compile(r"^\\\t[-\d.]+\t[-\d.]+$")


class LabelError(ValueError):
    """A label file isn't an Audacity label export of `role: words` labels."""


@dataclass(frozen=True)
class Label:
    """One reference turn, in seconds from the recording's start."""

    start: float
    end: float
    role: str
    words: str


def parse_audacity(text: str, *, offset: float = 0.0, source: str = "labels") -> list[Label]:
    """Parses `start<TAB>end<TAB>role: words` lines; times are shifted by `offset`.

    Labels may overlap (two people at once). Any other line is an error, so a
    label someone forgot to give a role, or a file in another format, fails
    loudly instead of scoring wrong.
    """
    labels: list[Label] = []
    errors: list[str] = []
    for number, line in enumerate(text.splitlines(), 1):
        if not line.strip() or SPECTRAL.fullmatch(line.rstrip("\r")):
            continue
        fields = line.rstrip("\r").split("\t")
        if len(fields) != 3 or not NUMBER.fullmatch(fields[0]) or not NUMBER.fullmatch(fields[1]):
            errors.append(f"line {number}: expected start<TAB>end<TAB>role: words")
            continue
        start, end = float(fields[0]), float(fields[1])
        if end <= start:
            errors.append(f"line {number}: ends before it starts")
            continue
        role, colon, words = fields[2].partition(":")
        role = role.strip()
        if not colon or not ROLE.fullmatch(role):
            errors.append(
                f"line {number}: label must start with a role such as `chair:` or "
                f"`commenter-4:` (lowercase, no names), got {fields[2][:40]!r}"
            )
            continue
        labels.append(Label(start + offset, end + offset, role, " ".join(words.split())))
    if errors:
        raise LabelError(f"{source}: " + "; ".join(errors))
    if not labels:
        raise LabelError(f"{source}: no labels")
    return sorted(labels, key=lambda label: (label.start, label.end))


def write_audacity(rows: list[tuple[float, float, str]], path: Path, *, offset: float = 0.0) -> None:
    """Writes (start, end, text) as an Audacity label file, times relative to `offset`."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "".join(
            f"{start - offset:.6f}\t{end - offset:.6f}\t{' '.join(text.split())}\n"
            for start, end, text in rows
        )
    )


def label_turns(labels: list[Label]) -> list[Turn]:
    """The reference as speaker turns."""
    return [Turn(label.start, label.end, label.role) for label in labels]


def reference_text(labels: list[Label]) -> str:
    """Every label's words in time order, for plain WER."""
    return " ".join(label.words for label in labels if label.words)


def write_references(labels: list[Label], excerpt_id: str, folder: Path) -> list[Path]:
    """Writes `<excerpt>.rttm`, `<excerpt>.seglst.json` and `<excerpt>.ref.txt`."""
    rttm = folder / f"{excerpt_id}.rttm"
    seglst = folder / f"{excerpt_id}.seglst.json"
    text = folder / f"{excerpt_id}.ref.txt"
    write_rttm(label_turns(labels), excerpt_id, rttm)
    write_json(
        seglst_rows([(l.start, l.end, l.role, l.words) for l in labels], excerpt_id), seglst
    )
    text.write_text(reference_text(labels) + "\n")
    return [rttm, seglst, text]
