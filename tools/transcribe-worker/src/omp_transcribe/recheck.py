"""Second look at short remarks: who said "Second." or voted "Aye" (#215).

pyannote finds when a short remark starts and ends, but often gives it to the
clerk or a neighbor, since it groups voices from 10-second windows where a
half-second "Aye" barely counts. Here each short remark is compared on its own
with every speaker's voice from their longer turns.

One "Aye" is still thin evidence, so roll calls get more: every vote cast after
the same name is called is one person's, so those votes are compared together,
nobody votes for two names, and nobody answers to a name they call themselves,
whether in this roll or another. A vote or a second that still matches nobody
clearly gets no speaker, since a missing label is better than crediting the
wrong official.

The limits were set on one recording and checked on others; see
`docs/research/speaker-labels.md` before changing them.
"""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from omp_transcribe.speakers import Turn

# Turns a voice is learned from: the longest ones, at least this many seconds.
VOICE_TURN_SECONDS = 1.5
VOICE_TURNS = 25
VOICE_CLIP_SECONDS = 8.0
# Longer remarks are left to pyannote, which gets them right.
SHORT_SECONDS = 2.0
# A pause this long ends a remark, as a sentence end does.
REMARK_GAP_SECONDS = 1.0
# Kept around a remark, since word times can clip its edges.
PAD_SECONDS = 0.05
# A remark moves to another speaker only if the match is this good, and this
# much better than its current speaker's (cosine similarity).
MOVE_SCORE = 0.2
MOVE_MARGIN = 0.1
# A vote or a second keeps a speaker only if the match is this good, and this
# much better than the next person's; one heard only once needs a wider margin.
VOTE_SCORE = 0.15
VOTE_MARGIN = 0.05
ONCE_MARGIN = 0.1
# A roll call: this many votes this close together, each right after a name.
ROLL_VOTES = 3
ROLL_SECONDS = 30.0
ANSWER_SECONDS = 8.0
CALL_WORDS = 4

SENTENCE_END = re.compile(r"[.?!][\"')]*$")
VOTE = re.compile(r"^(aye|yes|yea|yeah|nay|no|abstain|i)[.,!?]*$", re.IGNORECASE)
SECOND = re.compile(
    r"^(?:i(?:'ll| will| would| can)? )?second(?: (?:that|it|the motion))?[.!]*$", re.IGNORECASE
)

# Turns a stretch of the recording, in seconds, into a unit-length voice
# vector; None if it is too short.
Embed = Callable[[float, float], Any]


@dataclass(frozen=True)
class Remark:
    """Consecutive words by one speaker, at most a sentence: `words[first:last]`."""

    first: int
    last: int
    start: float
    end: float
    text: str


@dataclass(frozen=True)
class Vote:
    """A one-word answer in a roll call, and the name called before it."""

    remark: int
    name: str
    # The whole call in plain words, such as "commissioner lee".
    call: str


def split_remarks(words: list[dict[str, Any]], labels: list[str | None]) -> list[Remark]:
    """Cuts the words at speaker changes, sentence ends and pauses."""
    remarks: list[Remark] = []
    first = 0
    for index in range(1, len(words) + 1):
        if index < len(words):
            before, word = words[index - 1], words[index]
            if (
                labels[index] == labels[index - 1]
                and not SENTENCE_END.search(str(before["word"]).strip())
                and float(word["start"]) - float(before["end"]) <= REMARK_GAP_SECONDS
            ):
                continue
        text = " ".join(str(w["word"]).strip() for w in words[first:index])
        start, end = float(words[first]["start"]), float(words[index - 1]["end"])
        remarks.append(Remark(first, index, start, end, text))
        first = index
    return remarks


def _plain(text: str) -> str:
    return " ".join(re.sub(r"[^\w' -]", "", text.lower()).split())


def find_votes(remarks: list[Remark]) -> list[Vote]:
    """One-word votes that each follow a short call, several close together."""
    found: list[Vote] = []
    for index in range(1, len(remarks)):
        call, answer = remarks[index - 1], remarks[index]
        if not VOTE.match(answer.text) or VOTE.match(call.text):
            continue
        if len(call.text.split()) > CALL_WORDS or answer.start - call.end > ANSWER_SECONDS:
            continue
        name = _plain(call.text).split()
        if name:
            found.append(Vote(index, name[-1], " ".join(name)))
    return [
        vote
        for vote in found
        if sum(
            abs(remarks[other.remark].start - remarks[vote.remark].start) <= ROLL_SECONDS
            for other in found
        )
        >= ROLL_VOTES
    ]


def _mean(vectors: list[Any]) -> Any:
    import numpy as np

    total = np.mean(vectors, axis=0)
    return total / np.linalg.norm(total)


def learn_voices(turns: list[Turn], embed: Embed) -> dict[str, Any]:
    """Each speaker's average voice, from their longest turns that nobody talks over."""
    ordered = sorted(turns, key=lambda t: (t.start, t.end))
    clear: dict[str, list[Turn]] = defaultdict(list)
    reach = float("-inf")  # The latest end of any earlier turn.
    for index, turn in enumerate(ordered):
        following = ordered[index + 1].start if index + 1 < len(ordered) else float("inf")
        start, end = max(turn.start, reach), min(turn.end, following)
        reach = max(reach, turn.end)
        if end - start >= VOICE_TURN_SECONDS:
            clear[turn.speaker].append(Turn(start, end, turn.speaker))
    voices: dict[str, Any] = {}
    for speaker, own in sorted(clear.items()):
        longest = sorted(own, key=lambda t: t.start - t.end)[:VOICE_TURNS]
        vectors = [
            vector
            for t in longest
            if (vector := embed(t.start, min(t.end, t.start + VOICE_CLIP_SECONDS))) is not None
        ]
        if vectors:
            voices[speaker] = _mean(vectors)
    return voices


def recheck_speakers(
    words: list[dict[str, Any]], labels: list[str | None], turns: list[Turn], embed: Embed
) -> list[str | None]:
    """Corrects the speakers of short remarks and votes; None marks a vote or second nobody clearly gave.

    Words must be in time order, with `labels` from `assign_speakers`. Whole
    lines without word times are left alone.
    """
    if not words or any(word.get("line") for word in words):
        return labels
    voices = learn_voices(turns, embed)
    if len(voices) < 2:
        return labels
    remarks = split_remarks(words, labels)
    votes = find_votes(remarks)
    speakers = [labels[remark.first] for remark in remarks]

    def listen(remark: Remark) -> Any:
        return embed(max(0.0, remark.start - PAD_SECONDS), remark.end + PAD_SECONDS)

    def match(vector: Any) -> dict[str, float]:
        return {speaker: float(voice @ vector) for speaker, voice in voices.items()}

    voted = {vote.remark for vote in votes}
    for index, remark in enumerate(remarks):
        if index in voted or SECOND.match(remark.text):
            continue
        if remark.end - remark.start > SHORT_SECONDS:
            continue
        vector = listen(remark)
        if vector is None:
            continue
        scores = match(vector)
        best = max(scores, key=lambda s: scores[s])
        current = scores.get(speakers[index] or "", float("-inf"))
        if scores[best] >= MOVE_SCORE and scores[best] - current > MOVE_MARGIN:
            speakers[index] = best

    for index, remark in enumerate(remarks):
        if index in voted or not SECOND.match(remark.text):
            continue
        vector = listen(remark)
        scores = match(vector) if vector is not None else {}
        margin, score, best = _clearest(scores)
        speakers[index] = best if score >= VOTE_SCORE and margin >= ONCE_MARGIN else None

    for speaker, cast in _place_votes(votes, remarks, speakers, listen, match):
        for vote in cast:
            speakers[vote.remark] = speaker

    out = list(labels)
    for remark, speaker in zip(remarks, speakers, strict=True):
        out[remark.first : remark.last] = [speaker] * (remark.last - remark.first)
    return out


def _place_votes(
    votes: list[Vote],
    remarks: list[Remark],
    speakers: list[str | None],
    listen: Callable[[Remark], Any],
    match: Callable[[Any], dict[str, float]],
) -> list[tuple[str | None, list[Vote]]]:
    """The speaker of each called name's votes, or None when it isn't clear.

    The clearest name is placed first, and its speaker is ruled out for the
    other names in the same roll calls, until no name left is clear. Whoever
    calls "Commissioner Lee" at any point isn't Lee: without that, an
    administrator who calls one roll can be given Lee's votes in the next. Only
    the call alone counts, since people do say their own name in a sentence.
    """
    callers: dict[str, set[str]] = defaultdict(set)
    for remark, speaker in zip(remarks, speakers, strict=True):
        if speaker is not None:
            callers[_plain(remark.text)].add(speaker)
    by_name: dict[str, list[Vote]] = defaultdict(list)
    for vote in votes:
        by_name[vote.name].append(vote)
    waiting: dict[str, dict[str, float]] = {}
    best: dict[str, float] = {}  # Each name's top score, before ruling anyone out.
    for name, cast in by_name.items():
        vectors = [v for vote in cast if (v := listen(remarks[vote.remark])) is not None]
        scores = match(_mean(vectors)) if vectors else {}
        best[name] = max(scores.values(), default=0.0)
        for vote in cast:
            for caller in callers[vote.call]:
                scores.pop(caller, None)
        waiting[name] = scores

    def together(one: str, other: str) -> bool:
        return any(
            abs(remarks[a.remark].start - remarks[b.remark].start) <= ROLL_SECONDS
            for a in by_name[one]
            for b in by_name[other]
        )

    placed: dict[str, str] = {}
    while waiting:
        ranked = [(*_clearest(scores), name) for name, scores in waiting.items()]
        clear = [
            (margin, score, speaker, name)
            for margin, score, speaker, name in ranked
            if score >= VOTE_SCORE
            # Far behind someone ruled out, the next voice is only a leftover.
            and best[name] - score <= VOTE_MARGIN
            and margin >= (VOTE_MARGIN if len(by_name[name]) > 1 else ONCE_MARGIN)
        ]
        if not clear:
            break
        _, _, speaker, name = max(clear)
        placed[name] = speaker
        del waiting[name]
        for other, scores in waiting.items():
            if together(name, other):
                scores.pop(speaker, None)
    return [(placed.get(name), cast) for name, cast in by_name.items()]


def _clearest(scores: dict[str, float]) -> tuple[float, float, str]:
    """The best match's margin over the next, its score, and who it is."""
    order = sorted(scores, key=lambda s: -scores[s])
    if not order:
        return 0.0, 0.0, ""
    second = scores[order[1]] if len(order) > 1 else 0.0
    return scores[order[0]] - second, scores[order[0]], order[0]
