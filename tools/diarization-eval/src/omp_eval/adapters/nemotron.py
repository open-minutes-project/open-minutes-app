"""Nemotron 3 Diarization through mlx-audio on the whole recording (#153).

Not the evaluation-only `-preview` repo. The model has a hard cap of 8 speaker
IDs (#148), so this is a comparison for bodies that stay at 8 voices or fewer.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from omp_eval.adapters.cohere import hub_revision
from omp_eval.audio import MeetingAudio
from omp_eval.formats import Turn
from omp_eval.systems import ModelInfo, Output, register

MODEL = "mlx-community/Nemotron-3-Diarization"
CAP = 8


def segment_turns(segments: Any) -> list[Turn]:
    """mlx-audio's diarization segments as turns named SPEAKER_00, SPEAKER_01, …"""
    turns = [
        Turn(round(float(s.start), 3), round(float(s.end), 3), f"SPEAKER_{int(s.speaker):02d}")
        for s in segments
    ]
    return sorted(turns, key=lambda t: (t.start, t.end, t.speaker))


class Nemotron:
    """Runs on the full 16 kHz WAV, never on the worker's 10-minute pieces."""

    name = "nemotron"
    kind = "diarize"

    def __init__(self) -> None:
        self.model: Any = None

    def info(self) -> ModelInfo:
        return ModelInfo(MODEL, hub_revision(MODEL), {"speaker_cap": CAP, "input": "full.wav"})

    def run(self, audio: MeetingAudio, scratch: Path) -> Output:
        if self.model is None:
            from mlx_audio.vad import load

            self.model = load(MODEL, strict=True)
        result = self.model.generate(str(audio.full_wav))
        return Output(turns=segment_turns(result.segments), raw={"num_speakers": int(result.num_speakers)})


register("nemotron")(Nemotron)
