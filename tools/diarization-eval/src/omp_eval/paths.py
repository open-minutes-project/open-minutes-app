"""Where things live: large files in the working directory, small ones in the repo."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

# tools/diarization-eval, for the committed manifest, references and results.
PROJECT_DIR = Path(__file__).resolve().parents[2]


def default_work_dir() -> Path:
    """`OMP_EVAL_DIR`, or the cache folder ADR 0013 keeps media in."""
    configured = os.environ.get("OMP_EVAL_DIR")
    if configured:
        return Path(configured).expanduser()
    return Path.home() / "Library" / "Caches" / "OpenMinutes" / "diarization-eval"


@dataclass(frozen=True)
class Paths:
    """Every path the harness reads or writes."""

    work: Path
    project: Path = PROJECT_DIR

    @classmethod
    def default(cls) -> Paths:
        """Paths from the environment."""
        return cls(default_work_dir())

    def audio_dir(self, meeting: str) -> Path:
        """Source audio and full-length WAV for one meeting."""
        return self.work / "audio" / meeting

    def full_wav(self, meeting: str) -> Path:
        """The whole recording as 16 kHz mono WAV."""
        return self.audio_dir(meeting) / "full.wav"

    def excerpt_wav(self, excerpt: str) -> Path:
        """One excerpt's WAV, for labeling."""
        return self.work / "excerpts" / f"{excerpt}.wav"

    def run_dir(self, system: str, meeting: str) -> Path:
        """One system's output for one meeting."""
        return self.work / "runs" / system / meeting

    def captions_dir(self, meeting: str) -> Path:
        """Existing captions and the rough references made from them."""
        return self.work / "captions" / meeting

    def kit_dir(self, excerpt: str) -> Path:
        """One excerpt's labeling kit."""
        return self.work / "kit" / excerpt

    def runs(self) -> Path:
        """All systems' outputs."""
        return self.work / "runs"

    @property
    def reference_dir(self) -> Path:
        """Hand labels and the references made from them (committed)."""
        return self.project / "reference"

    def labels(self, excerpt: str) -> Path:
        """Hunter's Audacity export for one excerpt."""
        return self.reference_dir / f"{excerpt}.txt"

    @property
    def results_dir(self) -> Path:
        """Scored summaries (committed)."""
        return self.project / "results"
