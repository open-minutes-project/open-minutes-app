from __future__ import annotations

from typing import Any

import numpy as np

from omp_transcribe.recheck import find_votes, learn_voices, recheck_speakers, split_remarks
from omp_transcribe.speakers import Turn

CLERK, ORTIZ, LEE, KIM = np.eye(4)
VOICES = {"CLERK": CLERK, "ORTIZ": ORTIZ, "LEE": LEE, "KIM": KIM}


def blend(**parts: float) -> Any:
    """A voice vector that is mostly noise-free shares of the known voices."""
    vector = sum(share * VOICES[name] for name, share in parts.items())
    return vector / np.linalg.norm(vector)


class Meeting:
    """Words with who pyannote says spoke them and what each stretch sounds like."""

    def __init__(self) -> None:
        self.words: list[dict[str, Any]] = []
        self.labels: list[str | None] = []
        self.turns: list[Turn] = []
        self.sounds: list[tuple[float, float, Any]] = []
        self.now = 0.0
        for name, voice in VOICES.items():  # Everyone speaks at length first.
            self.say("A long opening statement here.", name, voice, seconds=10)

    def say(self, text: str, heard: str, voice: Any, seconds: float = 0.4) -> int:
        """Adds a remark labeled `heard`; returns the index of its first word."""
        first = len(self.words)
        parts = text.split()
        step = seconds / len(parts)
        for index, part in enumerate(parts):
            start = self.now + index * step
            self.words.append({"word": part, "start": start, "end": start + step})
            self.labels.append(heard)
        self.turns.append(Turn(self.now, self.now + seconds, heard))
        self.sounds.append((self.now, self.now + seconds, voice))
        self.now += seconds + 0.3
        return first

    def embed(self, start: float, end: float) -> Any:
        middle = (start + end) / 2
        return next((v for a, b, v in self.sounds if a <= middle <= b), None)

    def recheck(self) -> list[str | None]:
        return recheck_speakers(self.words, self.labels, self.turns, self.embed)


def test_votes_go_to_the_member_whose_name_was_called() -> None:
    meeting = Meeting()
    votes: list[tuple[int, str]] = []
    for _ in range(2):
        for name, voice in (("Ortiz", ORTIZ), ("Lee", LEE), ("Kim", KIM)):
            meeting.say(f"Commissioner {name}?", "CLERK", CLERK)
            votes.append((meeting.say("Aye.", "CLERK", voice), name.upper()))
    labels = meeting.recheck()
    assert [labels[i] for i, _ in votes] == [name for _, name in votes]


def test_a_members_votes_are_compared_together() -> None:
    meeting = Meeting()
    # Alone, Ortiz's second vote sounds more like Lee.
    sounds = (blend(ORTIZ=0.9, LEE=0.1), blend(ORTIZ=0.45, LEE=0.55), blend(ORTIZ=0.9, KIM=0.1))
    votes = []
    for sound in sounds:
        meeting.say("Commissioner Ortiz?", "CLERK", CLERK)
        votes.append(meeting.say("Aye.", "LEE", sound))
    labels = meeting.recheck()
    assert [labels[i] for i in votes] == ["ORTIZ"] * 3


def test_a_clear_voter_is_ruled_out_for_the_other_names() -> None:
    meeting = Meeting()
    votes = []
    for _ in range(2):
        for name, voice in (
            ("Ortiz", ORTIZ),
            ("Lee", blend(LEE=0.5, ORTIZ=0.5)),  # Unclear until Ortiz is placed.
            ("Kim", KIM),
        ):
            meeting.say(f"Commissioner {name}?", "CLERK", CLERK)
            votes.append(meeting.say("Aye.", "CLERK", voice))
    labels = meeting.recheck()
    assert [labels[i] for i in votes] == ["ORTIZ", "LEE", "KIM"] * 2


def test_an_unclear_vote_has_no_speaker_and_never_the_callers() -> None:
    meeting = Meeting()
    unclear = blend(CLERK=0.8, ORTIZ=0.3, LEE=0.3, KIM=0.3)
    votes = []
    for name in ("Ortiz", "Lee", "Kim"):
        meeting.say(f"Commissioner {name}?", "CLERK", CLERK)
        votes.append(meeting.say("Aye.", "CLERK", unclear))
    labels = meeting.recheck()
    assert [labels[i] for i in votes] == [None, None, None]


def roll_call_after(call: str, vote: Any) -> str | None:
    """Kim once says `call`; then the clerk calls Lee, whose vote sounds like `vote`."""
    meeting = Meeting()
    meeting.say(call, "KIM", KIM, seconds=3)
    votes = []
    for name, sound in (("Ortiz", ORTIZ), ("Lee", vote), ("Ortiz", ORTIZ), ("Lee", vote)):
        meeting.say(f"Commissioner {name}?", "CLERK", CLERK)
        votes.append(meeting.say("Aye.", "CLERK", sound))
    labels = meeting.recheck()
    assert labels[votes[1]] == labels[votes[3]]
    return labels[votes[1]]


def test_whoever_called_a_name_in_another_roll_never_gets_its_votes() -> None:
    # Lee's votes sound more like Kim, who called the first roll of the meeting.
    assert roll_call_after("Commissioner Lee.", blend(KIM=0.6, LEE=0.3)) is None
    # Close enough to Kim's voice, Lee's own still counts.
    assert roll_call_after("Commissioner Lee.", blend(KIM=0.52, LEE=0.5)) == "LEE"


def test_a_name_said_in_a_sentence_rules_nobody_out() -> None:
    said = "I am Commissioner Lee Kim and glad to be here."
    assert roll_call_after(said, blend(KIM=0.9, LEE=0.1)) == "KIM"


def test_a_second_moves_to_its_voice_or_loses_its_speaker() -> None:
    meeting = Meeting()
    meeting.say("I move to approve the consent agenda.", "ORTIZ", ORTIZ, seconds=3)
    clear = meeting.say("I'll second that.", "ORTIZ", LEE)
    unclear = meeting.say("Second.", "ORTIZ", blend(LEE=0.5, KIM=0.5))
    labels = meeting.recheck()
    assert labels[clear : clear + 3] == ["LEE"] * 3
    assert labels[unclear] is None


def test_other_short_remarks_move_only_on_a_clear_match() -> None:
    meeting = Meeting()
    wrong = meeting.say("Thank you.", "CLERK", KIM)
    close = meeting.say("All right.", "CLERK", blend(CLERK=0.48, KIM=0.52))
    long = meeting.say("This one runs for a while.", "CLERK", KIM, seconds=4)
    labels = meeting.recheck()
    assert labels[wrong] == "KIM"
    assert labels[close] == "CLERK"
    assert labels[long] == "CLERK"  # Long remarks stay with pyannote.


def test_a_yes_in_conversation_is_not_a_roll_call() -> None:
    meeting = Meeting()
    meeting.say("Is that right?", "CLERK", CLERK)
    meeting.say("Yes.", "ORTIZ", ORTIZ)
    assert find_votes(split_remarks(meeting.words, meeting.labels)) == []


def test_voices_come_from_long_turns_nobody_talks_over() -> None:
    heard: list[tuple[float, float]] = []

    def embed(start: float, end: float) -> Any:
        heard.append((start, end))
        return CLERK

    turns = [Turn(0, 20, "A"), Turn(18, 25, "B"), Turn(30, 31, "C")]
    assert set(learn_voices(turns, embed)) == {"A", "B"}
    assert heard == [(0, 8.0), (20, 25)]


def test_labels_are_unchanged_without_word_times_or_a_second_voice() -> None:
    line = [{"word": "Whole line.", "start": 0.0, "end": 0.0, "line": True}]
    assert recheck_speakers(line, ["A"], [Turn(0, 9, "A")], lambda _a, _b: CLERK) == ["A"]
    aye = [{"word": "Aye.", "start": 1.0, "end": 1.4}]
    assert recheck_speakers(aye, ["A"], [Turn(0, 9, "A")], lambda _a, _b: CLERK) == ["A"]
