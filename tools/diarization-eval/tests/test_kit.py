import json
from pathlib import Path

import pytest

from omp_eval import kit
from omp_eval.formats import Word, write_words
from omp_eval.labels import Label, parse_audacity
from omp_eval.manifest import parse_testset
from omp_eval.paths import Paths
from tests.test_pipeline import MANIFEST, write_wav


@pytest.fixture
def setup(tmp_path: Path) -> tuple[Paths, object]:
    paths = Paths(tmp_path / "work", tmp_path / "project")
    testset = parse_testset(MANIFEST)  # m1, excerpt m1-ex at 20-40 s
    write_wav(paths.full_wav("m1"), 60)
    words = [Word(i + 0.0, i + 0.5, w) for i, w in enumerate(("Good", "evening.") * 30)]
    write_words(words, paths.run_dir("cohere", "m1") / "words.json")
    (paths.run_dir("cohere", "m1") / "run.json").write_text("{}")
    return paths, testset


def test_kit_has_audio_prefill_words_and_brief(setup: tuple[Paths, object]) -> None:
    paths, testset = setup
    folder = kit.build_kit(testset, testset.excerpt("m1-ex"), paths)
    prefill = (folder / "prefill.txt").read_text().splitlines()
    # Times are relative to the excerpt; no speakers yet, so `labels` would reject it.
    # The worker ends a line at a sentence end once it has 4 words.
    assert prefill[0] == "0.000000\t3.500000\tGood evening. Good evening."
    assert (folder / "words.tsv").read_text().splitlines()[1] == "0.000\t0.500\tGood"
    brief = (folder / "README.md").read_text()
    assert "reference/m1-ex.txt" in brief and "openminutesproject.org/meetings/meeting_1" in brief
    assert (folder / "audio.wav").stat().st_size > 0


def labels(*rows: tuple[float, float, str]) -> list[Label]:
    return [Label(s, e, r, "words") for s, e, r in rows]


def test_review_window_picks_the_busiest_stretch_on_label_boundaries() -> None:
    drafted = labels((0, 100, "chair"), (100, 110, "clerk"), (110, 120, "chair"), (120, 130, "commenter-1"), (130, 400, "commenter-1"))
    windows = kit.review_windows(drafted, 0, 400, 1)
    start, end = windows[0]
    assert start in (0, 100) and end in (130, 400) and end - start <= kit.REVIEW_CLIP_SECONDS
    assert all(l.start >= start and l.end <= end or l.end <= start or l.start >= end for l in drafted)


def test_review_corrections_replace_labels_inside_the_clip(setup: tuple[Paths, object]) -> None:
    paths, testset = setup
    excerpt = testset.excerpt("m1-ex")
    paths.reference_dir.mkdir(parents=True)
    paths.labels("m1-ex").write_text("0\t5\tchair: a\n5\t10\tclerk: b\n10\t20\tchair: c\n")
    review = paths.reference_dir / "review"
    review.mkdir()
    (review / "clips.json").write_text(json.dumps([{"clip": "m1-ex-r1", "excerpt": "m1-ex", "start": 25, "end": 30}]))
    # Hunter hears that the second turn starts later and is a commissioner.
    (review / "m1-ex-r1.txt").write_text("0\t1.5\tchair: a\n1.5\t5\tcommissioner-1: b\n")
    result = kit.reference_labels(excerpt, paths)
    assert [(l.start, l.end, l.role) for l in result] == [
        (20, 25, "chair"),
        (25, 26.5, "chair"),
        (26.5, 30, "commissioner-1"),
        (30, 40, "chair"),
    ]


def test_build_review_cuts_clips_and_lists_them(setup: tuple[Paths, object]) -> None:
    paths, testset = setup
    paths.reference_dir.mkdir(parents=True)
    paths.labels("m1-ex").write_text("0\t5\tchair: a\n5\t10\tclerk: b\n10\t20\tchair: c\n")
    clips = kit.build_review(testset, paths)
    assert clips == [{"clip": "m1-ex-r1", "excerpt": "m1-ex", "start": 20.0, "end": 40.0}]
    text = (paths.work / "review" / "m1-ex-r1.txt").read_text()
    assert parse_audacity(text)[1].role == "clerk"
    assert "m1-ex-r1" in (paths.work / "review" / "README.md").read_text()


def test_review_tolerates_rounding_at_clip_edges() -> None:
    drafted = labels((10.1 + 0.2, 12, "chair"), (12, 14, "clerk"))
    fixed = labels((10.3, 12, "chair"), (12, 14, "commissioner-1"))
    result = kit.apply_review(drafted, fixed, 10.3, 14)
    assert [l.role for l in result] == ["chair", "commissioner-1"]
