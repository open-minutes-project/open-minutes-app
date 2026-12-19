import sys
import types
import wave
from dataclasses import dataclass
from pathlib import Path

import pytest

from omp_eval.adapters import pyannote as adapter
from omp_eval.audio import MeetingAudio
from omp_eval.formats import Turn


@dataclass
class Segment:
    start: float
    end: float


class Annotation:
    def __init__(self, tracks: list[tuple[float, float, str]]) -> None:
        self.tracks = tracks

    def itertracks(self, yield_label: bool = False):
        for start, end, label in self.tracks:
            yield Segment(start, end), None, label


class FakePipeline:
    calls: list[dict] = []

    @classmethod
    def from_pretrained(cls, repo: str) -> "FakePipeline":
        assert repo == adapter.MODEL
        return cls()

    def to(self, device: object) -> None:
        self.device = device

    def __call__(self, audio: dict, **kwargs: object) -> types.SimpleNamespace:
        FakePipeline.calls.append({"rate": audio["sample_rate"], "shape": tuple(audio["waveform"].shape), **kwargs})
        both = Annotation([(5.0, 7.0, "SPEAKER_01"), (0.0, 6.0, "SPEAKER_00")])
        return types.SimpleNamespace(
            speaker_diarization=both,
            exclusive_speaker_diarization=Annotation([(0.0, 5.0, "SPEAKER_00"), (5.0, 7.0, "SPEAKER_01")]),
        )


@pytest.fixture
def fake_modules(monkeypatch: pytest.MonkeyPatch) -> None:
    np = pytest.importorskip("numpy")

    class Tensor:
        def __init__(self, array):
            self.array = array

        def __getitem__(self, key):
            return Tensor(self.array[key])

        @property
        def shape(self):
            return self.array.shape

    torch = types.ModuleType("torch")
    torch.from_numpy = lambda a: Tensor(np.asarray(a))
    torch.device = lambda name: name
    audio_mod = types.ModuleType("pyannote.audio")
    audio_mod.Pipeline = FakePipeline
    monkeypatch.setitem(sys.modules, "torch", torch)
    monkeypatch.setitem(sys.modules, "pyannote.audio", audio_mod)
    FakePipeline.calls = []


def meeting_audio(tmp_path: Path, expected: int = 14) -> MeetingAudio:
    path = tmp_path / "full.wav"
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(16000)
        out.writeframes(b"\x00\x00" * 16000)
    meeting = types.SimpleNamespace(id="m", expected_speakers=expected)
    return MeetingAudio(meeting, path, path, 1.0)  # type: ignore[arg-type]


def test_runs_without_a_hint_and_keeps_overlap(fake_modules: None, tmp_path: Path) -> None:
    output = adapter.Pyannote().run(meeting_audio(tmp_path), tmp_path)
    assert FakePipeline.calls == [{"rate": 16000, "shape": (1, 16000)}]
    assert output.turns == [Turn(0.0, 6.0, "SPEAKER_00"), Turn(5.0, 7.0, "SPEAKER_01")]
    assert output.raw["max_speakers"] is None
    assert output.raw["exclusive"] == [[0.0, 5.0, "SPEAKER_00"], [5.0, 7.0, "SPEAKER_01"]]


def test_hint_variant_caps_at_expected_plus_two(fake_modules: None, tmp_path: Path) -> None:
    system = adapter.Pyannote(hint=True)
    assert system.name == "pyannote-hint"
    output = system.run(meeting_audio(tmp_path, expected=14), tmp_path)
    assert FakePipeline.calls[0]["max_speakers"] == 16
    assert output.raw["max_speakers"] == 16


def test_rejects_stereo(tmp_path: Path) -> None:
    pytest.importorskip("numpy")
    path = tmp_path / "stereo.wav"
    with wave.open(str(path), "wb") as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(16000)
        out.writeframes(b"\x00\x00\x00\x00")
    with pytest.raises(ValueError):
        adapter.read_pcm(path)
