"""Scores a system's whole-meeting output against hand labels, one excerpt window at a time."""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import cache
from typing import Any

from omp_eval.formats import Turn, Word, seglst_rows
from omp_eval.labels import Label, label_turns, reference_text
from omp_eval.merge import assign_speakers, speaker_lines

# pyannote.metrics splits the collar in half on each side: 0.5 is ±0.25 s.
DER_COLLAR = 0.5
# meeteval's usual collar for time-constrained cpWER, in seconds.
TCP_COLLAR = 5.0
# A role needs this much speech in an excerpt before its mapping counts.
MIN_ROLE_SECONDS = 1.0


@cache
def _normalizer() -> Any:
    from whisper_normalizer.english import EnglishTextNormalizer

    return EnglishTextNormalizer()


def normalize(text: str) -> str:
    """Whisper's English normalizer, so every WER shares one text form."""
    return " ".join(_normalizer()(text).split())


def crop_words(words: list[Word], start: float, end: float) -> list[Word]:
    """Words whose middle falls in [start, end)."""
    return [w for w in words if start <= (w.start + w.end) / 2 < end]


def crop_turns(turns: list[Turn], start: float, end: float) -> list[Turn]:
    """Turns clipped to [start, end]."""
    return [
        Turn(max(t.start, start), min(t.end, end), t.speaker)
        for t in turns
        if t.end > start and t.start < end
    ]


def _annotation(turns: list[Turn], uri: str) -> Any:
    from pyannote.core import Annotation, Segment

    annotation = Annotation(uri=uri)
    for index, turn in enumerate(turns):
        if turn.end > turn.start:
            annotation[Segment(turn.start, turn.end), index] = turn.speaker
    return annotation


def diarization_scores(
    reference: list[Turn], hypothesis: list[Turn], start: float, end: float, uri: str = "x"
) -> dict[str, float]:
    """DER parts (collar ±0.25 s, overlap scored), purity and coverage within [start, end]."""
    from pyannote.core import Segment, Timeline
    from pyannote.metrics.diarization import (
        DiarizationCoverage,
        DiarizationErrorRate,
        DiarizationPurity,
    )

    uem = Timeline([Segment(start, end)], uri=uri)
    ref = _annotation(reference, uri)
    hyp = _annotation(crop_turns(hypothesis, start, end), uri)
    parts = DiarizationErrorRate(collar=DER_COLLAR, skip_overlap=False)(
        ref, hyp, uem=uem, detailed=True
    )
    return {
        "total": parts["total"],
        "missed": parts["missed detection"],
        "false_alarm": parts["false alarm"],
        "confusion": parts["confusion"],
        "der": parts["diarization error rate"],
        "purity": DiarizationPurity(collar=DER_COLLAR, skip_overlap=False)(ref, hyp, uem=uem),
        "coverage": DiarizationCoverage(collar=DER_COLLAR, skip_overlap=False)(
            ref, hyp, uem=uem
        ),
    }


def word_errors(reference: str, hypothesis: str) -> dict[str, float]:
    """Plain WER after normalizing both texts, with its counts."""
    import jiwer

    ref, hyp = normalize(reference), normalize(hypothesis)
    if not ref:
        raise ValueError("The reference has no words")
    out = jiwer.process_words(ref, hyp or "")
    errors = out.substitutions + out.deletions + out.insertions
    length = out.hits + out.substitutions + out.deletions
    return {"errors": errors, "length": length, "wer": errors / length}


def _seglst(rows: list[tuple[float, float, str, str]], session: str) -> Any:
    from meeteval.io import SegLST

    kept = [(s, e, spk, normalize(text)) for s, e, spk, text in rows]
    return SegLST(seglst_rows([row for row in kept if row[3]], session))


def speaker_word_errors(
    labels: list[Label], words: list[Word], session: str
) -> dict[str, dict[str, float]]:
    """cpWER and tcpWER (meeteval) for one window of labels and already-cropped words."""
    from meeteval.wer.api import cpwer, tcpwer

    reference = _seglst([(l.start, l.end, l.role, l.words) for l in labels], session)
    hypothesis = _seglst(
        [(line.start, line.end, line.speaker or "none", line.text) for line in speaker_lines(words)],
        session,
    )
    out: dict[str, dict[str, float]] = {}
    for name, result in (
        ("cpwer", cpwer(reference, hypothesis)),
        ("tcpwer", tcpwer(reference, hypothesis, collar=TCP_COLLAR)),
    ):
        rate = result[session]
        out[name] = {
            "errors": rate.errors,
            "length": rate.length,
            name: rate.error_rate,
        }
    return out


def role_map(
    reference: list[Turn], hypothesis: list[Turn], start: float, end: float
) -> dict[str, dict[str, float]]:
    """Seconds each reference role shares with each system speaker in [start, end]."""
    out: dict[str, dict[str, float]] = {}
    hyp = crop_turns(hypothesis, start, end)
    for ref in crop_turns(reference, start, end):
        for turn in hyp:
            overlap = min(ref.end, turn.end) - max(ref.start, turn.start)
            if overlap > 0:
                shares = out.setdefault(ref.speaker, {})
                shares[turn.speaker] = shares.get(turn.speaker, 0.0) + overlap
    return out


def main_ids(mapping: dict[str, dict[str, float]]) -> dict[str, str]:
    """Each role's main system speaker, for roles with enough shared speech."""
    return {
        role: max(sorted(shares), key=lambda s: shares[s])
        for role, shares in mapping.items()
        if sum(shares.values()) >= MIN_ROLE_SECONDS
    }


@dataclass
class Consistency:
    """Whether each person keeps one system ID, and whether IDs hold one person."""

    roles: dict[str, list[str]] = field(default_factory=dict)
    shared: dict[str, list[str]] = field(default_factory=dict)

    @property
    def split_roles(self) -> list[str]:
        """Roles whose main system ID differs between excerpts."""
        return sorted(role for role, ids in self.roles.items() if len(set(ids)) > 1)

    @property
    def consistent(self) -> bool:
        """Every role keeps one ID and no ID is the main one for two roles."""
        return not self.split_roles and not self.shared

    def as_dict(self) -> dict[str, Any]:
        """For the JSON summary."""
        return {
            "roles": len(self.roles),
            "split_roles": self.split_roles,
            "shared_ids": self.shared,
            "consistent": self.consistent,
        }


def consistency(mappings: list[dict[str, dict[str, float]]]) -> Consistency:
    """Checks role-to-ID mappings across all excerpts of one meeting."""
    result = Consistency()
    for mapping in mappings:
        for role, system_id in main_ids(mapping).items():
            result.roles.setdefault(role, []).append(system_id)
    holders: dict[str, set[str]] = {}
    for role, ids in result.roles.items():
        for system_id in ids:
            holders.setdefault(system_id, set()).add(role)
    result.shared = {sid: sorted(roles) for sid, roles in sorted(holders.items()) if len(roles) > 1}
    return result


def score_excerpt(
    labels: list[Label],
    words: list[Word] | None,
    turns: list[Turn] | None,
    start: float,
    end: float,
    session: str,
) -> dict[str, Any]:
    """Every per-excerpt metric a system's output allows: text only, speakers only, or both."""
    out: dict[str, Any] = {"excerpt": session, "seconds": end - start}
    reference = label_turns(labels)
    if turns is not None:
        out["diarization"] = diarization_scores(reference, turns, start, end, session)
        out["role_map"] = role_map(reference, turns, start, end)
    if words is not None:
        if turns is not None and any(w.speaker is None for w in words):
            words = assign_speakers(words, turns)
        cropped = crop_words(words, start, end)
        out["wer"] = word_errors(reference_text(labels), " ".join(w.word for w in cropped))
        if turns is not None:
            out.update(speaker_word_errors(labels, cropped, session))
    return out
