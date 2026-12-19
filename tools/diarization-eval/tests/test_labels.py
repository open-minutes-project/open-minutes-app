import json
from pathlib import Path

import pytest

from omp_eval.formats import read_rttm
from omp_eval.labels import LabelError, parse_audacity, reference_text, write_audacity, write_references

EXPORT = (
    "0.000000\t4.500000\tchair: The meeting will come to order.\n"
    "\\\t100.0\t4000.0\n"
    "4.200000\t6.000000\tcommissioner-2: Second.\n"
    "4.400000\t5.000000\tcommenter-4: Thank you.\n"
)


def test_parses_overlaps_spectral_lines_and_offset() -> None:
    labels = parse_audacity(EXPORT, offset=600)
    assert [(l.start, l.end, l.role) for l in labels] == [
        (600, 604.5, "chair"),
        (604.2, 606, "commissioner-2"),
        (604.4, 605, "commenter-4"),
    ]
    assert reference_text(labels) == "The meeting will come to order. Second. Thank you."


@pytest.mark.parametrize(
    "line, message",
    [
        ("0\t1\tThe meeting will come to order.", "role"),
        ("0\t1\tChair: hello", "role"),
        ("0\t1\tJane Doe: hello", "role"),
        ("2\t1\tchair: backwards", "ends before"),
        ("0,5\t1\tchair: comma decimal", "expected start"),
        ("WEBVTT", "expected start"),
        ("0\t1", "expected start"),
    ],
)
def test_rejects_bad_lines_loudly(line: str, message: str) -> None:
    with pytest.raises(LabelError, match=message):
        parse_audacity(EXPORT + line + "\n", source="ex.txt")


def test_reports_every_bad_line() -> None:
    with pytest.raises(LabelError) as error:
        parse_audacity("0\t1\tno role\n1\t2\talso none\n")
    assert "line 1" in str(error.value) and "line 2" in str(error.value)


def test_empty_file_is_an_error() -> None:
    with pytest.raises(LabelError, match="no labels"):
        parse_audacity("\n")


def test_writes_rttm_seglst_and_text(tmp_path: Path) -> None:
    labels = parse_audacity(EXPORT, offset=600)
    write_references(labels, "bcc-public-comment", tmp_path)
    rttm = (tmp_path / "bcc-public-comment.rttm").read_text().splitlines()
    assert rttm[0] == "SPEAKER bcc-public-comment 1 600.000 4.500 <NA> <NA> chair <NA> <NA>"
    turns = read_rttm(tmp_path / "bcc-public-comment.rttm")["bcc-public-comment"]
    assert [t.speaker for t in turns] == ["chair", "commissioner-2", "commenter-4"]
    seglst = json.loads((tmp_path / "bcc-public-comment.seglst.json").read_text())
    assert seglst[1] == {
        "session_id": "bcc-public-comment",
        "speaker": "commissioner-2",
        "start_time": 604.2,
        "end_time": 606.0,
        "words": "Second.",
    }
    assert (tmp_path / "bcc-public-comment.ref.txt").read_text().startswith("The meeting")


def test_prefill_round_trips_once_given_roles(tmp_path: Path) -> None:
    path = tmp_path / "kit.txt"
    write_audacity([(610.0, 612.5, "Good  morning."), (613.0, 614.0, "Hi.")], path, offset=600)
    text = path.read_text()
    assert text.splitlines()[0] == "10.000000\t12.500000\tGood morning."
    with pytest.raises(LabelError):
        parse_audacity(text)
    labeled = text.replace("\tGood", "\tchair: Good").replace("\tHi", "\tclerk: Hi")
    assert [l.start for l in parse_audacity(labeled, offset=600)] == [610.0, 613.0]
