import copy
import json
from pathlib import Path
from typing import Any

import pytest

from omp_eval.manifest import ManifestError, load_testset, parse_testset

VALID: dict[str, Any] = {
    "meetings": [
        {
            "id": "bcc",
            "site_meeting_id": "meeting_1",
            "body": "Board",
            "date": "2026-12-10",
            "audio": {"kind": "youtube", "video_id": "W6C4e6fhSNY"},
            "duration": "1:04:51",
            "expected_speakers": 14,
            "speaker_count_source": "minutes",
        },
        {
            "id": "council",
            "site_meeting_id": "meeting_2",
            "body": "Council",
            "date": "2026-11-04",
            "audio": {"kind": "archive", "url": "https://archive.org/download/x/x.mp3"},
            "expected_speakers": 9,
            "speaker_count_source": "minutes",
        },
    ],
    "excerpts": [
        {"id": "bcc-vote", "meeting": "bcc", "start": "43:00", "end": "53:00", "purpose": "vote"},
        {"id": "bcc-comment", "meeting": "bcc", "start": 780, "end": 1380, "purpose": "comment"},
    ],
}


def test_committed_manifest_is_valid() -> None:
    testset = load_testset()
    assert testset.meetings


def test_parses_times_and_orders_excerpts() -> None:
    testset = parse_testset(VALID)
    assert testset.meeting("bcc").duration_seconds == 3891
    assert [e.id for e in testset.excerpts_for("bcc")] == ["bcc-comment", "bcc-vote"]
    assert testset.excerpt("bcc-vote").seconds == 600


def broken(path: str, value: Any) -> dict[str, Any]:
    data = copy.deepcopy(VALID)
    target: Any = data
    keys = path.split(".")
    for key in keys[:-1]:
        target = target[int(key)] if key.isdigit() else target[key]
    if value is KeyError:
        del target[keys[-1]]
    else:
        target[keys[-1]] = value
    return data


@pytest.mark.parametrize(
    "data",
    [
        broken("meetings.0.id", "Has Spaces"),
        broken("meetings.0.date", "Dec 10"),
        broken("meetings.0.expected_speakers", 0),
        broken("meetings.0.expected_speakers", True),
        broken("meetings.0.audio", {"kind": "youtube", "video_id": "short"}),
        broken("meetings.1.audio", {"kind": "archive", "url": "http://x"}),
        broken("meetings.1.audio", {"kind": "vimeo"}),
        broken("meetings.0.speaker_count_source", KeyError),
        broken("meetings.0.surprise", 1),
        broken("meetings.1.id", "bcc"),
        broken("excerpts.0.meeting", "nope"),
        broken("excerpts.0.end", "40:00"),
        broken("excerpts.0.end", "1:10:00"),
        broken("excerpts.0.start", "ten"),
        broken("excerpts.1.end", 2700),
        broken("excerpts.1.id", "bcc-vote"),
        broken("meetings.1.audio", {"kind": "zoom", "url": "https://example.com/rec/share/x"}),
        broken("meetings.0.caption_video_id", "nope"),
    ],
)
def test_rejects_bad_manifests(data: dict[str, Any]) -> None:
    with pytest.raises(ManifestError):
        parse_testset(data)


def test_zoom_source_and_caption_video() -> None:
    data = broken("meetings.1.audio", {"kind": "zoom", "url": "https://happyvalleyor.zoom.us/rec/share/aB-c.d_E"})
    data["meetings"][1]["caption_video_id"] = "W6C4e6fhSNY"
    meeting = parse_testset(data).meeting("council")
    assert meeting.audio.kind == "zoom" and meeting.youtube_id == "W6C4e6fhSNY"
    assert parse_testset(VALID).meeting("bcc").youtube_id == "W6C4e6fhSNY"


def test_bad_json(tmp_path: Path) -> None:
    path = tmp_path / "testset.json"
    path.write_text("{")
    with pytest.raises(ManifestError, match="not valid JSON"):
        load_testset(path)
    path.write_text(json.dumps(VALID))
    assert load_testset(path).meeting("council").audio.url
