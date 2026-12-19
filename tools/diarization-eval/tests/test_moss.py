from omp_eval.adapters.moss import Segment, join_windows, match_speakers, parse_segments, segment_words, windows
from omp_eval.formats import Turn


def test_short_recordings_are_one_window() -> None:
    assert windows(3600) == [(0.0, 3600)]


def test_windows_overlap_and_end_at_the_recording_end() -> None:
    assert windows(250, window=100, overlap=10) == [(0.0, 100), (90, 190), (180, 250)]


def test_parse_takes_speaker_from_text_prefix() -> None:
    raw = [
        {"start": 0.0, "end": 2.0, "text": "[S01] Call to order.", "speaker_id": "S01"},
        {"start": 2.0, "end": 3.0, "text": "[S02]   "},
        {"start": 3.0, "end": 4.0, "text": "no speaker here"},
    ]
    assert parse_segments(raw) == [Segment(0.0, 2.0, "S01", "Call to order.")]


def test_words_spread_over_the_segment() -> None:
    words = segment_words(Segment(1.0, 3.0, "S01", "a b"), 100, "S04")
    assert [(w.start, w.end, w.word, w.speaker) for w in words] == [(101.0, 102.0, "a", "S04"), (102.0, 103.0, "b", "S04")]


def test_match_by_greatest_shared_talk_time_each_side_once() -> None:
    earlier = [Turn(90, 95, "S01"), Turn(95, 100, "S02")]
    later = [Turn(90, 94, "S02"), Turn(94, 100, "S01"), Turn(99.5, 100, "S03")]
    # Later S02 overlaps earlier S01 for 4 s; later S01 overlaps earlier S02 for 5 s.
    # Later S03 shares only 0.5 s with earlier S02, below the minimum, so it stays new.
    assert match_speakers(earlier, later, 90, 100) == {"S01": "S02", "S02": "S01"}


def test_join_keeps_ids_across_windows_and_numbers_new_speakers() -> None:
    first = (0.0, 100.0, [Segment(0, 80, "S01", "chair speaks"), Segment(80, 100, "S02", "clerk reads roll")])
    # The second window starts at 90 and numbers its own speakers from S01 again.
    second = (
        90.0,
        200.0,
        [Segment(0, 10, "S01", "clerk keeps reading"), Segment(10, 50, "S02", "new commenter"), Segment(50, 110, "S03", "chair")],
    )
    turns, words, joins = join_windows([first, second])
    assert joins == [{"at": 95.0, "overlap": [90.0, 100.0], "matched": {"S01": "S02"}, "unmatched": ["S02", "S03"]}]
    assert turns == [
        Turn(0, 80, "S01"),
        Turn(80, 95.0, "S02"),
        Turn(95.0, 100.0, "S02"),
        Turn(100.0, 140.0, "S03"),
        Turn(140.0, 200.0, "S04"),
    ]
    # Nothing from before the cut is taken twice.
    assert all(w.start < 95 for w in words if w.word in {"chair", "speaks", "clerk", "reads", "roll"} and w.speaker == "S01")
    assert [w.word for w in words if w.start >= 95][:2] == ["reading", "new"]
