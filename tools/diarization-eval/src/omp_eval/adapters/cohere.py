"""Today's worker path: Cohere Transcribe 2 (8-bit MLX) on the worker's own 10-minute pieces."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from omp_transcribe.worker import field, result_lines

from omp_eval.audio import MeetingAudio
from omp_eval.formats import Word
from omp_eval.systems import ModelInfo, Output, register

MODEL = "mlx-community/cohere-transcribe-2.0-8bit"
CHUNK_SECONDS = 600
SETTINGS = {
    "language": "en",
    "transcript_mode": "verbatim",
    "word_timestamps": True,
    "chunk_seconds": CHUNK_SECONDS,
}


def hub_revision(repo: str) -> str | None:
    """The commit of a Hugging Face model as cached on this machine (its `refs/main`)."""
    try:
        from huggingface_hub.constants import HF_HUB_CACHE

        ref = Path(HF_HUB_CACHE) / f"models--{repo.replace('/', '--')}" / "refs" / "main"
        return ref.read_text().strip() or None
    except (ImportError, OSError):
        return None


def result_words(result: Any, offset: float) -> list[Word]:
    """Every word with a timestamp from an mlx-audio result, shifted to the recording's time."""
    segments = field(result, "segments") or []
    raw = [w for s in segments for w in (field(s, "words") or [])] or (field(result, "words") or [])
    words: list[Word] = []
    for item in raw:
        text = str(field(item, "word", field(item, "text", "")) or "").strip()
        if not text:
            continue
        start = float(field(item, "start", 0) or 0)
        words.append(Word(start + offset, float(field(item, "end", start) or start) + offset, text))
    return words


class Cohere:
    """Runs exactly what `Engine.transcribe` and `run_job` run, keeping the words too."""

    name = "cohere"
    kind = "transcribe"

    def __init__(self) -> None:
        self.model: Any = None

    def info(self) -> ModelInfo:
        return ModelInfo(MODEL, hub_revision(MODEL), SETTINGS)

    def run(self, audio: MeetingAudio, scratch: Path) -> Output:
        if self.model is None:
            from mlx_audio.stt import load

            self.model = load(MODEL)
        words: list[Word] = []
        lines: list[tuple[float, str]] = []
        for path, offset in audio.worker_chunks(scratch, CHUNK_SECONDS):
            result = self.model.generate(
                str(path),
                language=SETTINGS["language"],
                transcript_mode=SETTINGS["transcript_mode"],
                word_timestamps=SETTINGS["word_timestamps"],
            )
            # The worker stores round((offset + start) * 1000) per line.
            lines += [(offset + start, text) for start, text in result_lines(result)]
            words += result_words(result, offset)
            path.unlink()
        return Output(words=words, worker_lines=lines)


register("cohere")(Cohere)
