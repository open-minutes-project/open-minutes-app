"""The committed test set: meetings, where their audio comes from, and excerpts."""

from __future__ import annotations

import datetime
import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from omp_transcribe.worker import YOUTUBE_VIDEO_ID

from omp_eval.paths import PROJECT_DIR

SLUG = re.compile(r"^[a-z0-9][a-z0-9-]*$")
ZOOM_SHARE = re.compile(r"^https://(?:[\w-]+\.)?zoom\.us/rec/share/[\w.-]+$")
CLOCK = re.compile(r"^(?:(\d+):)?([0-5]?\d):([0-5]\d(?:\.\d+)?)$")
DEFAULT_PATH = PROJECT_DIR / "testset.json"


class ManifestError(ValueError):
    """The test-set manifest is malformed."""


@dataclass(frozen=True)
class AudioSource:
    """Where a meeting's audio comes from, the same two kinds the worker handles."""

    kind: str  # "archive" or "youtube", as the worker fetches; or "zoom" for Happy Valley
    url: str | None = None
    video_id: str | None = None


@dataclass(frozen=True)
class Meeting:
    """One recording in the test set."""

    id: str
    site_meeting_id: str
    body: str
    date: str
    audio: AudioSource
    expected_speakers: int
    speaker_count_source: str
    duration_seconds: float | None = None
    caption_video_id: str | None = None

    @property
    def youtube_id(self) -> str | None:
        """The YouTube video whose captions serve as a rough text reference."""
        return self.caption_video_id or self.audio.video_id


@dataclass(frozen=True)
class Excerpt:
    """A hand-labeled window of a meeting, in seconds from the recording's start."""

    id: str
    meeting: str
    start: float
    end: float
    purpose: str

    @property
    def seconds(self) -> float:
        """The excerpt's length."""
        return self.end - self.start


@dataclass(frozen=True)
class TestSet:
    """The whole manifest."""

    meetings: tuple[Meeting, ...]
    excerpts: tuple[Excerpt, ...]

    def meeting(self, meeting_id: str) -> Meeting:
        """Finds one meeting by its ID."""
        for meeting in self.meetings:
            if meeting.id == meeting_id:
                return meeting
        raise ManifestError(f"No meeting {meeting_id!r} in the test set")

    def excerpt(self, excerpt_id: str) -> Excerpt:
        """Finds one excerpt by its ID."""
        for excerpt in self.excerpts:
            if excerpt.id == excerpt_id:
                return excerpt
        raise ManifestError(f"No excerpt {excerpt_id!r} in the test set")

    def excerpts_for(self, meeting_id: str) -> list[Excerpt]:
        """Lists a meeting's excerpts in time order."""
        return sorted(
            (e for e in self.excerpts if e.meeting == meeting_id), key=lambda e: e.start
        )


def parse_time(value: Any, where: str) -> float:
    """Reads seconds given as a number or as "H:MM:SS" / "MM:SS"."""
    if isinstance(value, bool):
        raise ManifestError(f"{where}: expected a time, got {value!r}")
    if isinstance(value, (int, float)):
        seconds = float(value)
    elif isinstance(value, str) and (match := CLOCK.fullmatch(value.strip())):
        hours, minutes, secs = match.groups()
        seconds = int(hours or 0) * 3600 + int(minutes) * 60 + float(secs)
    else:
        raise ManifestError(f"{where}: expected seconds or H:MM:SS, got {value!r}")
    if seconds < 0:
        raise ManifestError(f"{where}: time can't be negative")
    return seconds


def _object(data: Any, where: str, required: set[str], optional: set[str]) -> dict[str, Any]:
    if not isinstance(data, dict):
        raise ManifestError(f"{where}: expected an object")
    missing = required - data.keys()
    if missing:
        raise ManifestError(f"{where}: missing {', '.join(sorted(missing))}")
    unknown = data.keys() - required - optional
    if unknown:
        raise ManifestError(f"{where}: unknown field {', '.join(sorted(unknown))}")
    return data


def _text(data: dict[str, Any], key: str, where: str) -> str:
    value = data[key]
    if not isinstance(value, str) or not value.strip():
        raise ManifestError(f"{where}.{key}: expected non-empty text")
    return value


def _slug(data: dict[str, Any], key: str, where: str) -> str:
    value = _text(data, key, where)
    if not SLUG.fullmatch(value):
        raise ManifestError(f"{where}.{key}: {value!r} must be lowercase letters, digits and -")
    return value


def _audio(data: Any, where: str) -> AudioSource:
    data = _object(data, where, {"kind"}, {"url", "video_id"})
    kind = data["kind"]
    if kind == "archive":
        url = data.get("url")
        if not isinstance(url, str) or not url.startswith("https://") or "video_id" in data:
            raise ManifestError(f"{where}: an archive source needs an https url and no video_id")
        return AudioSource(kind, url=url)
    if kind == "youtube":
        video_id = data.get("video_id")
        if not isinstance(video_id, str) or not YOUTUBE_VIDEO_ID.fullmatch(video_id):
            raise ManifestError(f"{where}: a youtube source needs an 11-character video_id")
        if "url" in data:
            raise ManifestError(f"{where}: a youtube source takes video_id, not url")
        return AudioSource(kind, video_id=video_id)
    if kind == "zoom":
        url = data.get("url")
        if not isinstance(url, str) or not ZOOM_SHARE.fullmatch(url) or "video_id" in data:
            raise ManifestError(f"{where}: a zoom source needs a zoom.us/rec/share/ link")
        return AudioSource(kind, url=url)
    raise ManifestError(f"{where}.kind: expected archive, youtube or zoom, got {kind!r}")


def parse_testset(data: Any) -> TestSet:
    """Validates a decoded manifest and returns it as dataclasses."""
    data = _object(data, "testset", {"meetings", "excerpts"}, {"$comment"})
    if not isinstance(data["meetings"], list) or not isinstance(data["excerpts"], list):
        raise ManifestError("testset: meetings and excerpts must be lists")
    meetings: list[Meeting] = []
    for index, raw in enumerate(data["meetings"]):
        where = f"meetings[{index}]"
        raw = _object(
            raw,
            where,
            {
                "id",
                "site_meeting_id",
                "body",
                "date",
                "audio",
                "expected_speakers",
                "speaker_count_source",
            },
            {"duration", "caption_video_id", "$comment"},
        )
        date = _text(raw, "date", where)
        try:
            datetime.date.fromisoformat(date)
        except ValueError as error:
            raise ManifestError(f"{where}.date: expected YYYY-MM-DD") from error
        count = raw["expected_speakers"]
        if isinstance(count, bool) or not isinstance(count, int) or count < 1:
            raise ManifestError(f"{where}.expected_speakers: expected a positive whole number")
        duration = raw.get("duration")
        captions = raw.get("caption_video_id")
        if captions is not None and (
            not isinstance(captions, str) or not YOUTUBE_VIDEO_ID.fullmatch(captions)
        ):
            raise ManifestError(f"{where}.caption_video_id: expected an 11-character video ID")
        meetings.append(
            Meeting(
                id=_slug(raw, "id", where),
                site_meeting_id=_text(raw, "site_meeting_id", where),
                body=_text(raw, "body", where),
                date=date,
                audio=_audio(raw["audio"], f"{where}.audio"),
                expected_speakers=count,
                speaker_count_source=_text(raw, "speaker_count_source", where),
                duration_seconds=None
                if duration is None
                else parse_time(duration, f"{where}.duration"),
                caption_video_id=captions,
            )
        )
    by_id = {m.id: m for m in meetings}
    if len(by_id) != len(meetings):
        raise ManifestError("testset: meeting IDs must be unique")

    excerpts: list[Excerpt] = []
    for index, raw in enumerate(data["excerpts"]):
        where = f"excerpts[{index}]"
        raw = _object(raw, where, {"id", "meeting", "start", "end", "purpose"}, {"$comment"})
        meeting_id = _text(raw, "meeting", where)
        if meeting_id not in by_id:
            raise ManifestError(f"{where}.meeting: no meeting {meeting_id!r}")
        start = parse_time(raw["start"], f"{where}.start")
        end = parse_time(raw["end"], f"{where}.end")
        if end <= start:
            raise ManifestError(f"{where}: end must come after start")
        duration = by_id[meeting_id].duration_seconds
        if duration is not None and end > duration:
            raise ManifestError(f"{where}: ends after the recording does")
        excerpts.append(
            Excerpt(
                id=_slug(raw, "id", where),
                meeting=meeting_id,
                start=start,
                end=end,
                purpose=_text(raw, "purpose", where),
            )
        )
    if len({e.id for e in excerpts}) != len(excerpts):
        raise ManifestError("testset: excerpt IDs must be unique")
    for meeting_id in by_id:
        spans = sorted((e.start, e.end) for e in excerpts if e.meeting == meeting_id)
        for (_, end), (start, _) in zip(spans, spans[1:]):
            if start < end:
                raise ManifestError(f"testset: excerpts of {meeting_id} overlap")
    return TestSet(tuple(meetings), tuple(excerpts))


def load_testset(path: Path | None = None) -> TestSet:
    """Reads and validates `testset.json`."""
    path = path or DEFAULT_PATH
    try:
        data = json.loads(path.read_text())
    except json.JSONDecodeError as error:
        raise ManifestError(f"{path}: not valid JSON ({error})") from error
    return parse_testset(data)
