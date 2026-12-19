import sys
import types
from pathlib import Path

import pytest

from omp_eval.adapters import nemotron as adapter
from omp_eval.audio import MeetingAudio
from omp_eval.formats import Turn


class FakeModel:
    def __init__(self) -> None:
        self.paths: list[str] = []

    def generate(self, path: str) -> types.SimpleNamespace:
        self.paths.append(path)
        seg = types.SimpleNamespace
        return types.SimpleNamespace(
            num_speakers=2,
            segments=[seg(start=4.0, end=6.5, speaker=1), seg(start=0.0, end=4.0, speaker=0)],
        )


def test_runs_once_on_the_full_wav(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    model = FakeModel()
    loads: list[tuple] = []
    vad = types.ModuleType("mlx_audio.vad")
    vad.load = lambda repo, strict: loads.append((repo, strict)) or model
    monkeypatch.setitem(sys.modules, "mlx_audio", types.ModuleType("mlx_audio"))
    monkeypatch.setitem(sys.modules, "mlx_audio.vad", vad)

    meeting = types.SimpleNamespace(id="m", expected_speakers=5)
    audio = MeetingAudio(meeting, tmp_path / "src", tmp_path / "full.wav", 6.5)  # type: ignore[arg-type]
    system = adapter.Nemotron()
    output = system.run(audio, tmp_path)
    system.run(audio, tmp_path)

    assert loads == [(adapter.MODEL, True)]
    assert model.paths == [str(tmp_path / "full.wav")] * 2
    assert output.turns == [Turn(0.0, 4.0, "SPEAKER_00"), Turn(4.0, 6.5, "SPEAKER_01")]
    assert output.raw == {"num_speakers": 2}
