from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from omp_transcribe.install import Prerequisites, install_worker
from omp_transcribe.config import LocalPaths
from omp_transcribe.speakers import Turn, assign_speakers, hf_token_file, number_speakers
from omp_transcribe.worker import build_lines, result_words, run_worker
from tests.support import install_runner
from tests.test_worker import FakeSite


def word(text: str, start: float, end: float, piece: int = 1) -> dict[str, Any]:
    return {"word": text, "start": start, "end": end, "piece": piece}


def test_each_word_takes_the_speaker_covering_most_of_it() -> None:
    turns = [Turn(0.0, 2.0, "SPEAKER_01"), Turn(1.9, 5.0, "SPEAKER_00")]
    words = [
        word("Hi", 0.2, 0.5),
        word("there.", 1.5, 2.0),  # Mostly the first turn.
        word("Thanks.", 2.5, 3.0),
        word("Gap", 6.0, 6.5),  # No turn: keeps the previous speaker.
    ]
    assert assign_speakers(words, turns) == [
        "SPEAKER_01",
        "SPEAKER_01",
        "SPEAKER_00",
        "SPEAKER_00",
    ]


def test_words_before_any_turn_take_the_nearest_and_no_turns_means_no_speaker() -> None:
    assert assign_speakers([word("Early", 0.0, 0.2)], [Turn(3.0, 4.0, "B")]) == ["B"]
    assert assign_speakers([word("Alone", 0.0, 0.2)], []) == [None]
    # A zero-length word counts where a turn holds its instant.
    assert assign_speakers([word("Aye", 1.0, 1.0)], [Turn(0.5, 1.5, "A")]) == ["A"]


def test_speakers_are_numbered_in_order_of_first_speech() -> None:
    assert number_speakers(["SPEAKER_03", "SPEAKER_00", None, "SPEAKER_03"]) == [1, 2, None, 1]


def test_lines_break_at_each_speaker_change_and_carry_the_speaker() -> None:
    turns = [Turn(0.0, 3.0, "SPEAKER_05"), Turn(3.0, 6.0, "SPEAKER_02")]
    words = [
        word("Call", 0.0, 0.3),
        word("the", 0.3, 0.5),
        word("roll.", 0.5, 1.0),
        word("Aye.", 3.2, 3.5),
        word("Aye", 3.6, 3.9),
    ]
    assert build_lines(words, turns) == [
        {"start": 0, "text": "Call the roll.", "speaker": 1},
        {"start": 3200, "text": "Aye. Aye", "speaker": 2},
    ]


def test_lines_without_turns_match_the_worker_before_speaker_labels() -> None:
    words = [
        word("End", 590.0, 599.0, piece=1),
        word("of", 600.0, 600.2, piece=2),
        word("piece.", 600.2, 600.5, piece=2),
    ]
    # A line never spans two pieces, and no speaker is sent.
    assert build_lines(words, None) == [
        {"start": 590000, "text": "End"},
        {"start": 600000, "text": "of piece."},
    ]


def test_result_words_falls_back_to_whole_segments() -> None:
    assert result_words({"segments": [{"start": 1.5, "end": 3.0, "text": " Hello. "}]}) == [
        {"word": "Hello.", "start": 1.5, "end": 3.0, "line": True}
    ]
    assert result_words({"text": "Just text"}) == [
        {"word": "Just text", "start": 0.0, "end": 0.0, "line": True}
    ]
    assert result_words(
        {"segments": [{"words": [{"word": " Hi", "start": 0.1, "end": 0.3}]}]}
    ) == [{"word": " Hi", "start": 0.1, "end": 0.3}]


class FakeEngine:
    name = "fake-transcriber"

    def transcribe(self, path: Path, _language: str) -> list[dict[str, Any]]:
        if path.name == "chunk-0001.wav":
            return [{"word": "Move", "start": 1.0, "end": 1.4}, {"word": "approval.", "start": 1.4, "end": 2.0}]
        return [{"word": "Second.", "start": 0.5, "end": 1.0}]


class FakeDiarizer:
    name = "pyannote/speaker-diarization-community-1"

    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.seen: list[Path] = []

    def turns(self, wav: Path) -> list[Turn]:
        self.seen.append(wav)
        assert wav.read_bytes() == b"wav of audio"
        if self.fail:
            raise RuntimeError("out of memory")
        return [Turn(0.0, 5.0, "SPEAKER_07"), Turn(600.0, 602.0, "SPEAKER_01")]

    def voice_embedder(self, wav: Path) -> Any:
        import numpy as np

        # The recording is still there, though its pieces are cut.
        assert wav.read_bytes() == b"wav of audio"
        # The second sounds like neither speaker.
        first, last, other = np.eye(3)

        def embed(start: float, end: float) -> Any:
            if end - start < 1:
                return other
            return first if start < 600 else last

        return embed


def diarized_job(monkeypatch: pytest.MonkeyPatch) -> tuple[FakeSite, list[str]]:
    from omp_transcribe import worker as worker_module

    def fake_to_wav(source: Path, target: Path) -> None:
        target.write_bytes(b"wav of " + source.read_bytes())

    def fake_split(source: Path, folder: Path, _seconds: int) -> list[tuple[Path, float]]:
        assert source.name == "audio.wav"
        chunks = []
        for index, offset in ((1, 0.0), (2, 600.0)):
            chunk = folder / f"chunk-{index:04d}.wav"
            chunk.write_bytes(b"wav")
            chunks.append((chunk, offset))
        return chunks

    monkeypatch.setattr(worker_module, "download", lambda _url, path: path.write_bytes(b"audio"))
    monkeypatch.setattr(worker_module, "to_wav", fake_to_wav)
    monkeypatch.setattr(worker_module, "split_audio", fake_split)
    site = FakeSite()
    site.claims = [
        {"id": "job_1", "audioUrl": "https://archive.org/a", "audioSeconds": 610, "language": "en"}
    ]
    logs: list[str] = []
    return site, logs


def test_a_diarized_job_sends_speaker_numbers_across_pieces(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    site, logs = diarized_job(monkeypatch)
    diarizer = FakeDiarizer()
    code = run_worker(
        site,  # type: ignore[arg-type]
        FakeEngine(),  # type: ignore[arg-type]
        once=True,
        diarizer=diarizer,  # type: ignore[arg-type]
        keep_awake_fn=lambda: None,
        log_fn=logs.append,
    )
    assert code == 0
    assert len(diarizer.seen) == 1
    assert site.results == [
        (
            "job_1",
            "fake-transcriber",
            [
                {"start": 1000, "text": "Move approval.", "speaker": 1},
                # Its voice matches nobody, so it isn't credited to anyone.
                {"start": 600500, "text": "Second."},
            ],
        )
    ]
    assert site.diarizers == ["pyannote/speaker-diarization-community-1"]
    # One heartbeat after the speaker pass, one per piece.
    assert site.heartbeats == ["job_1", "job_1", "job_1"]
    assert any("2 speakers" in line for line in logs)
    assert any("short remarks rechecked" in line for line in logs)


def test_a_failed_recheck_keeps_the_first_labels(monkeypatch: pytest.MonkeyPatch) -> None:
    site, logs = diarized_job(monkeypatch)

    class NoVoices(FakeDiarizer):
        def voice_embedder(self, wav: Path) -> Any:
            raise RuntimeError("no voice model")

    run_worker(
        site,  # type: ignore[arg-type]
        FakeEngine(),  # type: ignore[arg-type]
        once=True,
        diarizer=NoVoices(),  # type: ignore[arg-type]
        keep_awake_fn=lambda: None,
        log_fn=logs.append,
    )
    assert [line.get("speaker") for line in site.results[0][2]] == [1, 2]
    assert any("not rechecked (RuntimeError: no voice model)" in line for line in logs)


def test_a_failed_speaker_pass_still_saves_the_text(monkeypatch: pytest.MonkeyPatch) -> None:
    site, logs = diarized_job(monkeypatch)
    run_worker(
        site,  # type: ignore[arg-type]
        FakeEngine(),  # type: ignore[arg-type]
        once=True,
        diarizer=FakeDiarizer(fail=True),  # type: ignore[arg-type]
        keep_awake_fn=lambda: None,
        log_fn=logs.append,
    )
    assert site.failures == []
    assert site.results[0][2] == [
        {"start": 1000, "text": "Move approval."},
        {"start": 600500, "text": "Second."},
    ]
    assert site.diarizers == [None]
    assert any("no speaker labels (RuntimeError: out of memory)" in line for line in logs)


def test_install_adds_pyannote_only_for_speaker_labels(tmp_path: Path) -> None:
    paths = LocalPaths.for_user(tmp_path)
    prerequisites = Prerequisites(Path("/opt/homebrew/bin/uv"), Path("/opt/homebrew/bin/ffmpeg"))
    runner, calls = install_runner(paths)
    install_worker(paths, prerequisites, source="/repo", speakers=True, runner=runner)
    assert calls[-1][-2:] == ["pyannote.audio==4.2.0", "torch==2.16.0"]
    runner, calls = install_runner(paths)
    install_worker(paths, prerequisites, source="/repo", runner=runner)
    assert not any("torch==2.16.0" in command for command in calls)


def test_hugging_face_token_location(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("HF_TOKEN_PATH", raising=False)
    monkeypatch.delenv("HF_HOME", raising=False)
    assert hf_token_file(tmp_path) == tmp_path / ".cache" / "huggingface" / "token"
    monkeypatch.setenv("HF_HOME", str(tmp_path / "hf"))
    assert hf_token_file(tmp_path) == tmp_path / "hf" / "token"
