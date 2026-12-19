"""Model adapters. Each run sub-issue registers its own; only fakes live here for tests."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

from omp_eval.audio import MeetingAudio
from omp_eval.formats import Turn, Word

KINDS = ("transcribe", "diarize", "joint")


@dataclass
class Output:
    """What a system produced for one meeting.

    A transcriber gives `words` (and, to match the worker exactly, the
    `worker_lines` it built chunk by chunk); a diarizer gives `turns`; a joint
    model gives words with speakers and turns. `raw` is saved as-is.
    """

    words: list[Word] | None = None
    turns: list[Turn] | None = None
    worker_lines: list[tuple[float, str]] | None = None
    raw: Any = None


@dataclass(frozen=True)
class ModelInfo:
    """The exact model a run used."""

    repo: str
    revision: str | None
    settings: dict[str, Any] = field(default_factory=dict)


class System(Protocol):
    """A model adapter: load lazily, then run once per meeting."""

    name: str
    kind: str

    def info(self) -> ModelInfo:
        """The model repo, revision and settings."""
        ...

    def run(self, audio: MeetingAudio, scratch: Path) -> Output:
        """Processes one whole meeting; `scratch` is a temporary folder."""
        ...


REGISTRY: dict[str, Callable[[], System]] = {}


def register(name: str) -> Callable[[Callable[[], System]], Callable[[], System]]:
    """Adds an adapter factory under a name used on the command line."""

    def add(factory: Callable[[], System]) -> Callable[[], System]:
        if name in REGISTRY:
            raise ValueError(f"System {name!r} is already registered")
        REGISTRY[name] = factory
        return factory

    return add


def get(name: str) -> System:
    """Builds one registered adapter."""
    if name not in REGISTRY:
        known = ", ".join(sorted(REGISTRY)) or "none"
        raise KeyError(f"Unknown system {name!r} (registered: {known})")
    system = REGISTRY[name]()
    if system.kind not in KINDS:
        raise ValueError(f"System {name!r} has unknown kind {system.kind!r}")
    return system


# Fakes, for tests and for checking the plumbing on any machine: no model, no audio decoding.

FAKE_WORDS = ("order", "please", "the", "item", "is", "approved.")


@dataclass
class FakeTranscriber:
    """One word a second, cycling through FAKE_WORDS."""

    name: str = "fake-transcribe"
    kind: str = "transcribe"

    def info(self) -> ModelInfo:
        return ModelInfo("fake/transcribe", None, {"words_per_second": 1})

    def run(self, audio: MeetingAudio, scratch: Path) -> Output:
        words = [
            Word(float(i), i + 0.6, FAKE_WORDS[i % len(FAKE_WORDS)])
            for i in range(int(audio.seconds))
        ]
        return Output(words=words)


@dataclass
class FakeDiarizer:
    """Two speakers taking 10-second turns."""

    name: str = "fake-diarize"
    kind: str = "diarize"

    def info(self) -> ModelInfo:
        return ModelInfo("fake/diarize", None, {"turn_seconds": 10})

    def run(self, audio: MeetingAudio, scratch: Path) -> Output:
        turns = []
        start = 0.0
        while start < audio.seconds:
            end = min(start + 10, audio.seconds)
            turns.append(Turn(start, end, f"SPEAKER_{int(start // 10) % 2:02d}"))
            start = end
        return Output(turns=turns)


register("fake-transcribe")(FakeTranscriber)
register("fake-diarize")(FakeDiarizer)


def load_adapters() -> None:
    """Imports every module in `omp_eval.adapters` so each registers itself."""
    import importlib
    import pkgutil

    from omp_eval import adapters

    for module in pkgutil.iter_modules(adapters.__path__):
        importlib.import_module(f"{adapters.__name__}.{module.name}")
