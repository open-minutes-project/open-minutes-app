from pathlib import Path

import pytest

from omp_eval.formats import FormatError, Turn, Word, read_rttm, read_words, seglst_rows, write_rttm, write_words


def test_rttm_round_trip_sorted_and_skips_empty(tmp_path: Path) -> None:
    path = tmp_path / "a.rttm"
    write_rttm([Turn(5, 7.25, "SPEAKER_01"), Turn(0, 2, "SPEAKER_00"), Turn(3, 3, "X")], "m1", path)
    assert path.read_text().splitlines() == [
        "SPEAKER m1 1 0.000 2.000 <NA> <NA> SPEAKER_00 <NA> <NA>",
        "SPEAKER m1 1 5.000 2.250 <NA> <NA> SPEAKER_01 <NA> <NA>",
    ]
    assert read_rttm(path) == {"m1": [Turn(0, 2, "SPEAKER_00"), Turn(5, 7.25, "SPEAKER_01")]}


def test_rttm_rejects_spaces_and_bad_lines(tmp_path: Path) -> None:
    with pytest.raises(FormatError):
        write_rttm([Turn(0, 1, "Speaker 1")], "m", tmp_path / "x.rttm")
    bad = tmp_path / "bad.rttm"
    bad.write_text("LEXEME m 1 0 1 x\n")
    with pytest.raises(FormatError):
        read_rttm(bad)


def test_words_round_trip(tmp_path: Path) -> None:
    path = tmp_path / "words.json"
    words = [Word(0.1234, 0.5, "Hello,"), Word(0.6, 0.9, "world", "SPEAKER_00")]
    write_words(words, path)
    assert read_words(path) == [Word(0.123, 0.5, "Hello,"), Word(0.6, 0.9, "world", "SPEAKER_00")]


def test_seglst_rows_are_sorted() -> None:
    rows = seglst_rows([(5, 6, "b", "later"), (1, 2, "a", "first")], "ex")
    assert [r["words"] for r in rows] == ["first", "later"]
    assert set(rows[0]) == {"session_id", "speaker", "start_time", "end_time", "words"}
