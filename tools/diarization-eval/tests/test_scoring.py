import pytest

from omp_eval.formats import Turn, Word
from omp_eval.labels import parse_audacity
from omp_eval.scoring import (
    consistency,
    crop_turns,
    crop_words,
    diarization_scores,
    normalize,
    role_map,
    score_excerpt,
    word_errors,
)


def test_der_known_answer() -> None:
    reference = [Turn(0, 10, "chair"), Turn(10, 20, "clerk")]
    hypothesis = [Turn(0, 15, "S0"), Turn(15, 20, "S1")]
    scores = diarization_scores(reference, hypothesis, 0, 20)
    # The ±0.25 s collar drops 0.25 + 0.5 + 0.25 s around the three boundaries;
    # S0 then covers the clerk wrongly from 10.25 to 15.
    assert scores["total"] == pytest.approx(19)
    assert scores["confusion"] == pytest.approx(4.75)
    assert scores["missed"] == 0 and scores["false_alarm"] == 0
    assert scores["der"] == pytest.approx(4.75 / 19)


def test_der_counts_overlap_and_crops_to_the_window() -> None:
    reference = [Turn(100, 110, "chair"), Turn(105, 110, "commenter-1")]
    # Output outside the window must not count as false alarm.
    hypothesis = [Turn(0, 110, "S0"), Turn(110, 200, "S1")]
    scores = diarization_scores(reference, hypothesis, 100, 110)
    # Only the second (overlapping) voice is missed: 105.25 to 109.75.
    assert scores["false_alarm"] == 0
    assert scores["missed"] == pytest.approx(4.5)


def test_crop_words_by_midpoint_and_turns_by_clipping() -> None:
    words = [Word(9.5, 10.4, "edge"), Word(9.0, 9.4, "before"), Word(19.8, 20.4, "after")]
    assert [w.word for w in crop_words(words, 10, 20)] == []
    assert [w.word for w in crop_words(words, 9.9, 20.2)] == ["edge", "after"]
    assert crop_turns([Turn(0, 15, "A"), Turn(30, 40, "B")], 10, 20) == [Turn(10, 15, "A")]


def test_wer_normalizes_like_whisper() -> None:
    assert normalize("Mr. Smith's  $5 motion!") == "mister smiths $5 motion"
    result = word_errors("The motion carries.", "the motion carries")
    assert result["wer"] == 0
    assert word_errors("the cat sat down", "the cat down")["wer"] == 0.25


def test_score_excerpt_end_to_end() -> None:
    labels = parse_audacity(
        "0\t4\tchair: the meeting will come to order\n4\t8\tclerk: item one is the consent agenda\n",
        offset=100,
    )
    words, t = [], 100.0
    for speaker, text in (("S0", "the meeting will come to order"), ("S1", "item one is the consent agenda")):
        for token in text.split():
            words.append(Word(t, t + 0.5, token, speaker))
            t += 0.66
    turns = [Turn(100, 104, "S0"), Turn(104, 108, "S1")]
    scored = score_excerpt(labels, words, turns, 100, 108, "ex")
    assert scored["diarization"]["der"] == 0
    assert scored["wer"]["wer"] == 0
    assert scored["cpwer"]["cpwer"] == 0 and scored["tcpwer"]["tcpwer"] == 0
    # Merging both people into one ID costs every word of one of them twice:
    # 6 insertions on the chair's stream and 6 deletions on the clerk's.
    merged = [Word(w.start, w.end, w.word, "S0") for w in words]
    assert score_excerpt(labels, merged, turns, 100, 108, "ex")["cpwer"]["cpwer"] == 1.0
    text_only = score_excerpt(labels, words, None, 100, 108, "ex")
    assert "diarization" not in text_only and "cpwer" not in text_only


def test_consistency_across_excerpts() -> None:
    first = role_map([Turn(0, 10, "chair"), Turn(10, 20, "clerk")], [Turn(0, 10, "S0"), Turn(10, 20, "S1")], 0, 20)
    second = role_map([Turn(50, 60, "chair"), Turn(60, 70, "clerk")], [Turn(50, 60, "S0"), Turn(60, 70, "S1")], 50, 70)
    assert consistency([first, second]).consistent
    drifted = role_map([Turn(50, 60, "chair")], [Turn(50, 60, "S2")], 50, 70)
    result = consistency([first, drifted])
    assert result.split_roles == ["chair"] and not result.consistent
    shared = role_map([Turn(0, 5, "chair"), Turn(5, 10, "clerk")], [Turn(0, 10, "S0")], 0, 10)
    assert consistency([shared]).shared == {"S0": ["chair", "clerk"]}
