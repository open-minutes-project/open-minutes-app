"""Rough whole-meeting references from captions that already exist.

Zoom's transcript (Happy Valley) labels each cue with a speaker: "Speaker 3
(Committee): …" for voices Zoom separated on the room microphone, or a remote
participant's name. YouTube's captions (the School Board, the county's
uploads) have no speakers but give a text reference. Both are rough, used as
a sanity check beside the hand-checked excerpts, never imported into the app.
"""

from __future__ import annotations

import html
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from omp_eval.formats import Turn, Word

TIMING = re.compile(
    r"^(\d+:)?(\d\d):(\d\d)\.(\d{3}) --> (\d+:)?(\d\d):(\d\d)\.(\d{3})(?:\s.*)?$"
)
INLINE = re.compile(r"<(\d+:)?(\d\d):(\d\d)\.(\d{3})>")
TAG = re.compile(r"</?c[^>]*>|<\d[^>]*>")
SPEAKER = re.compile(r"^([^:]{1,60}):\s+(.*)$")


class CaptionError(ValueError):
    """Not a WebVTT file."""


@dataclass(frozen=True)
class Cue:
    """One WebVTT cue: its time span and raw payload lines."""

    start: float
    end: float
    lines: tuple[str, ...]

    @property
    def text(self) -> str:
        """The cue's text without inline tags."""
        return " ".join(" ".join(TAG.sub("", line).split()) for line in self.lines).strip()


def _seconds(hours: str | None, minutes: str, seconds: str, millis: str) -> float:
    return int((hours or "0:")[:-1]) * 3600 + int(minutes) * 60 + int(seconds) + int(millis) / 1000


def parse_vtt(text: str) -> list[Cue]:
    """Reads the cues of a WebVTT file."""
    lines = text.lstrip("\ufeff").splitlines()
    if not lines or not lines[0].startswith("WEBVTT"):
        raise CaptionError("Not a WebVTT file (no WEBVTT header)")
    cues: list[Cue] = []
    index = 1
    while index < len(lines):
        match = TIMING.match(lines[index].strip())
        index += 1
        if not match:
            continue
        g = match.groups()
        payload: list[str] = []
        # A cue ends at an empty line; YouTube's rolling cues hold lines of just a space.
        while index < len(lines) and lines[index] != "":
            payload.append(lines[index])
            index += 1
        cues.append(Cue(_seconds(*g[:4]), _seconds(*g[4:]), tuple(html.unescape(p) for p in payload)))
    return cues


def zoom_turns(cues: list[Cue]) -> tuple[list[Turn], list[tuple[float, float, str, str]], dict[str, str]]:
    """Zoom cues as anonymous turns (`zoom-1`, `zoom-2`, … by first appearance).

    Returns the turns, (start, end, speaker, words) rows, and the mapping from
    Zoom's label to the anonymous ID (kept out of the repository: it can hold
    names).
    """
    ids: dict[str, str] = {}
    turns: list[Turn] = []
    rows: list[tuple[float, float, str, str]] = []
    for cue in cues:
        match = SPEAKER.match(cue.text)
        if not match:
            continue
        label, words = match.group(1).strip(), match.group(2)
        speaker = ids.setdefault(label, f"zoom-{len(ids) + 1}")
        turns.append(Turn(cue.start, cue.end, speaker))
        rows.append((cue.start, cue.end, speaker, words))
    return turns, rows, ids


def youtube_words(cues: list[Cue]) -> list[Word]:
    """Words from YouTube's rolling automatic captions, each once, with its time.

    Each rolling cue repeats the previous line, then adds new words with inline
    `<00:00:07.040><c> word</c>` timings; only those new lines are read. Plain
    (uploaded) captions without inline timings give one word per token, spread
    over the cue.
    """
    words: list[Word] = []
    timed = any(INLINE.search(line) for cue in cues for line in cue.lines)
    for cue in cues:
        if timed:
            for line in cue.lines:
                if not INLINE.search(line):
                    continue
                parts = INLINE.split(line)
                # parts: first word, then (h, m, s, ms, word) groups.
                stamps = [cue.start]
                tokens = [TAG.sub("", parts[0]).strip()]
                for i in range(1, len(parts), 5):
                    stamps.append(_seconds(*parts[i : i + 4]))
                    tokens.append(TAG.sub("", parts[i + 4]).strip())
                ends = stamps[1:] + [cue.end]
                words += [Word(s, e, t) for s, e, t in zip(stamps, ends, tokens) if t]
        else:
            tokens = cue.text.split()
            step = (cue.end - cue.start) / max(len(tokens), 1)
            words += [
                Word(cue.start + i * step, cue.start + (i + 1) * step, token)
                for i, token in enumerate(tokens)
            ]
    return words


def fetch_youtube_captions(video_id: str, folder: Path) -> Path | None:
    """Downloads a video's English captions as VTT: uploaded ones and automatic ones.

    Uploaded captions read better as a text reference, but only YouTube's automatic
    captions mark speaker changes (`>>`), so both are kept when both exist.

    @param video_id: The YouTube video ID.
    @param folder: Where to save `youtube-uploaded.vtt` and `youtube-auto.vtt`.
    @returns: The file to use as a text reference (uploaded if any), or None.
    """
    template = folder / "captions.%(ext)s"
    for flag, name in (("--write-subs", "youtube-uploaded.vtt"), ("--write-auto-subs", "youtube-auto.vtt")):
        if (folder / name).exists():
            continue
        subprocess.run(
            [
                sys.executable,
                "-m",
                "yt_dlp",
                "--ignore-config",
                "--skip-download",
                flag,
                "--sub-langs",
                "en,en-US",
                "--sub-format",
                "vtt",
                "--output",
                str(template),
                f"https://www.youtube.com/watch?v={video_id}",
            ],
            capture_output=True,
            check=False,
        )
        found = sorted(folder.glob("captions.*.vtt"))
        if found:
            found[0].rename(folder / name)
        for extra in found[1:]:
            extra.unlink()
    return reference_vtt(folder)


def reference_vtt(folder: Path) -> Path | None:
    """The captions to use as a text reference: uploaded ones if any, else automatic.

    @param folder: A meeting's captions folder.
    @returns: The VTT file, or None.
    """
    for name in ("youtube-uploaded.vtt", "youtube-auto.vtt"):
        if (folder / name).exists():
            return folder / name
    return None
