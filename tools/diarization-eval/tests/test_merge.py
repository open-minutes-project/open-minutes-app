from omp_transcribe.worker import words_to_lines

from omp_eval.formats import Turn, Word
from omp_eval.merge import assign_speakers, speaker_lines, trial_rows, worker_rows


def words(*items: tuple[float, float, str]) -> list[Word]:
    return [Word(start, end, text) for start, end, text in items]


def test_word_takes_speaker_covering_most_of_it() -> None:
    turns = [Turn(0, 1.25, "A"), Turn(1.25, 3, "B")]
    out = assign_speakers(words((0.0, 0.5, "one"), (1.0, 1.75, "two"), (1.0, 1.5, "three")), turns)
    # "two" is 0.25 s in A and 0.5 s in B; "three" is split evenly, so the tie goes to A.
    assert [w.speaker for w in out] == ["A", "B", "A"]


def test_overlapping_turns_add_up_per_speaker() -> None:
    turns = [Turn(0, 2, "A"), Turn(0.9, 1.1, "B"), Turn(1.0, 1.5, "B")]
    out = assign_speakers(words((0.8, 1.6, "word")), turns)
    assert out[0].speaker == "A"


def test_word_in_gap_keeps_previous_speaker() -> None:
    turns = [Turn(0, 1, "A"), Turn(5, 6, "B")]
    out = assign_speakers(words((0.2, 0.6, "a"), (2, 2.5, "gap"), (5.1, 5.5, "b")), turns)
    assert [w.speaker for w in out] == ["A", "A", "B"]


def test_leading_gap_takes_nearest_turn_and_no_turns_means_no_speaker() -> None:
    turns = [Turn(3, 4, "B"), Turn(10, 11, "C")]
    assert assign_speakers(words((0, 0.5, "early")), turns)[0].speaker == "B"
    assert assign_speakers(words((0, 0.5, "x")), [])[0].speaker is None


def test_zero_length_word_uses_its_instant() -> None:
    out = assign_speakers(words((1.5, 1.5, "uh")), [Turn(0, 1, "A"), Turn(1, 2, "B")])
    assert out[0].speaker == "B"


def test_lines_follow_worker_rules_within_one_speaker() -> None:
    items = [(i * 0.5, i * 0.5 + 0.4, f"w{i}") for i in range(10)]
    items[4] = (2.0, 2.4, "end.")
    plain = words(*items)
    labeled = [Word(w.start, w.end, w.word, "A") for w in plain]
    expected = words_to_lines([{"start": w.start, "end": w.end, "word": w.word} for w in plain])
    lines = speaker_lines(labeled)
    assert [(line.start, line.text) for line in lines] == expected
    assert lines[0].end == 2.4 and lines[-1].end == 4.9


def test_lines_break_at_every_speaker_change() -> None:
    labeled = [
        Word(0, 0.4, "Second?", "A"),
        Word(0.5, 0.9, "Second", "B"),
        Word(1.0, 1.4, "it", "B"),
        Word(1.5, 1.9, "thanks", "A"),
    ]
    lines = speaker_lines(labeled)
    assert [(line.speaker, line.text) for line in lines] == [
        ("A", "Second?"),
        ("B", "Second it"),
        ("A", "thanks"),
    ]
    assert worker_rows(lines) == [
        [0, "Second?", "Speaker 1"],
        [500, "Second it", "Speaker 2"],
        [1500, "thanks", "Speaker 1"],
    ]
    assert trial_rows(lines)[1] == [500, "Speaker 2: Second it"]


def test_blank_words_are_skipped() -> None:
    lines = speaker_lines([Word(0, 1, " ", "A"), Word(1, 2, "hello", "A")])
    assert [(line.start, line.text) for line in lines] == [(1, "hello")]
