"""Speaker labels: pyannote Community-1 on the whole recording, then a speaker for each word.

pyannote won the speaker-label trials (#147, `tools/diarization-eval`): 8.7% DER
and cpWER within 4 points of plain WER on our meetings, with no cap on the
number of speakers. It runs once on the whole recording, before the audio is
cut into pieces for Cohere, so speaker numbers hold across the meeting.

The gated model loads with the token `hf auth login` saved; it is never read or
logged here. Run `python -m omp_transcribe.speakers` to download the model and
check access, as setup does.
"""

from __future__ import annotations

import os
import sys
import wave
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

MODEL = "pyannote/speaker-diarization-community-1"
# The revision the trials scored; a new one should be checked with the harness.
REVISION = "3533c8cf8e369892e6b79ff1bf80f7b0286a54ee"
# Less sound than this says nothing about whose voice it is.
MIN_VOICE_SECONDS = 0.1
MODEL_PAGE = f"https://huggingface.co/{MODEL}"


@dataclass(frozen=True)
class Turn:
    """A stretch of time, in seconds, when one speaker is talking."""

    start: float
    end: float
    speaker: str


def hf_token_file(home: Path) -> Path:
    """Where `hf auth login` saves its token, which the background worker reads."""
    custom = os.environ.get("HF_TOKEN_PATH")
    if custom:
        return Path(custom).expanduser()
    hf_home = os.environ.get("HF_HOME")
    if hf_home:
        return Path(hf_home).expanduser() / "token"
    return home / ".cache" / "huggingface" / "token"


def access_help() -> str:
    """How to give this Mac access to the gated model."""
    return (
        f"Accept the model's terms at {MODEL_PAGE} while signed in to Hugging Face, "
        "then run `hf auth login` on this Mac (brew install huggingface-cli). "
        "Or rerun setup with --no-speakers to transcribe without speaker labels."
    )


def read_pcm(path: Path) -> tuple[Any, int]:
    """A 16-bit mono WAV as float32 samples in [-1, 1), with its sample rate."""
    import numpy as np

    with wave.open(str(path)) as audio:
        if audio.getnchannels() != 1 or audio.getsampwidth() != 2:
            raise ValueError(f"{path.name} is not 16-bit mono")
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


class Diarizer:
    """pyannote Community-1, loaded once and reused across jobs."""

    def __init__(self, name: str = MODEL) -> None:
        self.name = name
        self.pipeline: Any = None

    def load(self) -> Any:
        """Loads the pipeline onto the GPU (MPS) when there is one."""
        if self.pipeline is None:
            try:
                import torch
                from pyannote.audio import Pipeline
            except ImportError as error:
                raise RuntimeError(
                    "pyannote.audio is missing; rerun `omp-transcribe setup`"
                ) from error
            try:
                pipeline = Pipeline.from_pretrained(self.name, revision=REVISION)
            except Exception as error:  # Gated, offline, or a bad token.
                raise RuntimeError(
                    f"Couldn't load {self.name}: {type(error).__name__}. {access_help()}"
                ) from error
            if pipeline is None:
                raise RuntimeError(f"Couldn't load {self.name}. {access_help()}")
            device = "mps" if torch.backends.mps.is_available() else "cpu"
            pipeline.to(torch.device(device))
            self.pipeline = pipeline
        return self.pipeline

    def turns(self, wav: Path) -> list[Turn]:
        """Finds who speaks when in a whole recording (16 kHz mono WAV).

        The waveform goes in from memory, since pyannote.audio 4.2 can't load
        torchcodec on the Mac.
        """
        import torch

        pipeline = self.load()
        samples, rate = read_pcm(wav)
        result = pipeline({"waveform": torch.from_numpy(samples)[None], "sample_rate": rate})
        turns = annotation_turns(result.speaker_diarization)
        if torch.backends.mps.is_available():
            # Hands memory back for Cohere, which runs next.
            torch.mps.empty_cache()
        return turns

    def voice_embedder(self, wav: Path) -> Callable[[float, float], Any]:
        """Turns stretches of a recording, in seconds, into unit-length voice vectors.

        It uses the voice model the pipeline already holds, at the same pinned
        revision. A stretch too short for the model gives None.
        """
        import numpy as np
        import torch

        # pyannote has no public name for it; the worker pins pyannote's version.
        model = self.load()._embedding
        samples, rate = read_pcm(wav)

        def embed(start: float, end: float) -> Any:
            clip = samples[max(0, round(start * rate)) : max(0, round(end * rate))]
            if len(clip) < max(MIN_VOICE_SECONDS * rate, model.min_num_samples):
                return None
            vector = model(torch.from_numpy(clip.copy())[None, None])[0]
            length = float(np.linalg.norm(vector))
            return vector / length if np.isfinite(length) and length > 0 else None

        return embed


def assign_speakers(words: list[dict[str, Any]], turns: list[Turn]) -> list[str | None]:
    """The speaker of each word: whose turns cover most of it.

    A word no turn covers keeps the previous word's speaker; words before the
    first covered word take the nearest turn's speaker. Words must be in time
    order; each has `start` and `end` in seconds.
    """
    ordered = sorted(turns, key=lambda t: t.start)
    out: list[str | None] = []
    previous: str | None = None
    # Sweep: `active` holds the turns that may still reach the current word.
    active: list[Turn] = []
    upcoming = 0
    for word in words:
        start = float(word["start"])
        end = max(float(word["end"]), start)
        while upcoming < len(ordered) and ordered[upcoming].start <= end:
            active.append(ordered[upcoming])
            upcoming += 1
        active = [t for t in active if t.end >= start]
        cover: dict[str, float] = {}
        middle = (start + end) / 2
        for turn in active:
            if end > start:
                overlap = min(end, turn.end) - max(start, turn.start)
            else:  # A zero-length word counts if a turn holds its instant.
                overlap = 1.0 if turn.start <= middle < turn.end else 0.0
            if overlap > 0:
                cover[turn.speaker] = cover.get(turn.speaker, 0.0) + overlap
        speaker: str | None
        if cover:
            # Ties go to the speaker named first in sorted order, so runs repeat.
            speaker = max(sorted(cover), key=lambda s: cover[s])
        elif previous is not None:
            speaker = previous
        elif ordered:
            speaker = min(
                ordered, key=lambda t: max(t.start - middle, middle - t.end, 0.0)
            ).speaker
        else:
            speaker = None
        previous = speaker
        out.append(speaker)
    return out


def number_speakers(labels: list[str | None]) -> list[int | None]:
    """Renumbers the diarizer's labels 1, 2, … in order of first speech."""
    numbers: dict[str, int] = {}
    out: list[int | None] = []
    for label in labels:
        if label is None:
            out.append(None)
            continue
        if label not in numbers:
            numbers[label] = len(numbers) + 1
        out.append(numbers[label])
    return out


def main() -> int:
    """Downloads the model and checks this Mac can load it; setup runs this."""
    try:
        Diarizer().load()
    except RuntimeError as error:
        print(error, file=sys.stderr)
        return 1
    print(f"{MODEL} is ready.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
