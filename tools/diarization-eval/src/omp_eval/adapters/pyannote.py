"""pyannote Community-1 speaker diarization on the whole recording (#154).

Follows #159's quick check: MPS, and an in-memory waveform from the 16 kHz WAV,
since pyannote.audio 4.2 can't load torchcodec on the Mac. The gated model
loads with the token `hf auth login` saved; it is never read or logged here.
"""

from __future__ import annotations

import wave
from pathlib import Path
from typing import Any

from omp_eval.adapters.cohere import hub_revision
from omp_eval.audio import MeetingAudio
from omp_eval.formats import Turn
from omp_eval.systems import ModelInfo, Output, register

MODEL = "pyannote/speaker-diarization-community-1"
DEVICE = "mps"
HINT_EXTRA = 2


def read_pcm(path: Path) -> tuple[Any, int]:
    """A 16-bit mono WAV as float32 samples in [-1, 1), with its sample rate."""
    import numpy as np

    with wave.open(str(path)) as audio:
        if audio.getnchannels() != 1 or audio.getsampwidth() != 2:
            raise ValueError(f"{path} is not 16-bit mono")
        rate = audio.getframerate()
        pcm = np.frombuffer(audio.readframes(audio.getnframes()), dtype=np.int16)
    return pcm.astype(np.float32) / 32768.0, rate


def annotation_turns(annotation: Any) -> list[Turn]:
    """Every track of a pyannote Annotation as turns, in time order."""
    turns = [
        Turn(round(segment.start, 3), round(segment.end, 3), str(label))
        for segment, _, label in annotation.itertracks(yield_label=True)
    ]
    return sorted(turns, key=lambda t: (t.start, t.end, t.speaker))


class Pyannote:
    """Community-1 with no speaker-count hint, or with `max_speakers` = expected + 2."""

    kind = "diarize"

    def __init__(self, hint: bool = False) -> None:
        self.hint = hint
        self.name = "pyannote-hint" if hint else "pyannote"
        self.pipeline: Any = None

    def info(self) -> ModelInfo:
        settings: dict[str, Any] = {"device": DEVICE, "input": "in-memory waveform, 16 kHz mono"}
        settings["max_speakers"] = f"expected + {HINT_EXTRA}" if self.hint else None
        return ModelInfo(MODEL, hub_revision(MODEL), settings)

    def load(self) -> Any:
        """The pipeline, loaded once and moved to the device."""
        if self.pipeline is None:
            import torch
            from pyannote.audio import Pipeline

            self.pipeline = Pipeline.from_pretrained(MODEL)
            self.pipeline.to(torch.device(DEVICE))
        return self.pipeline

    def run(self, audio: MeetingAudio, scratch: Path) -> Output:
        import torch

        samples, rate = read_pcm(audio.full_wav)
        kwargs: dict[str, Any] = {}
        if self.hint:
            kwargs["max_speakers"] = audio.meeting.expected_speakers + HINT_EXTRA
        result = self.load()({"waveform": torch.from_numpy(samples)[None], "sample_rate": rate}, **kwargs)
        turns = annotation_turns(result.speaker_diarization)
        exclusive = annotation_turns(result.exclusive_speaker_diarization)
        raw = {
            "max_speakers": kwargs.get("max_speakers"),
            "exclusive": [[t.start, t.end, t.speaker] for t in exclusive],
        }
        return Output(turns=turns, raw=raw)


register("pyannote")(Pyannote)
register("pyannote-hint")(lambda: Pyannote(hint=True))
