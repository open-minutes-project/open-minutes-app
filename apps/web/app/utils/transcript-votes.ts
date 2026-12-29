/**
 * Finds motions and votes in a transcript's words, so the page can show each
 * in a block of its own without speaker labels: software often mixes up the
 * voices in quick votes. Public bodies word their votes differently, so a vote
 * counts only when someone calls for it and answers follow; anything else is
 * left as it was. Attendance roll calls get the same treatment, since "Here"
 * is as short as "Aye".
 */

import { attendance, attendanceAnswer } from "./transcript-attendance.ts";
import {
  callForVote,
  isName,
  readAnswer,
  sentences,
  voteAnswer,
  wordCount,
} from "./transcript-sentences.ts";
import type { Sentence } from "./transcript-sentences.ts";

/** A name called in a vote, with the answer to it. */
export interface VoteCall {
  name: string;
  answer: string;
}

/** Part of a vote: words as spoken, or names called one after another. */
export type VoteLine = { text: string } | { calls: VoteCall[] };

/** Where a vote or an attendance roll call is in the text searched. */
export interface VoteSpan {
  start: number;
  end: number;
  /** Whether it takes attendance rather than votes. */
  rollCall: boolean;
}

/** A motion made in the first person: "I move to approve", "So moved". */
const motionMade =
  /\bso moved\b|\bI(?:[’']ll|[’']d| will| would)?(?:,? (?:uh|um|now|also|therefore|so|hereby|like to|I),?)* (?:move(?! (?:on|forward|back|around|here|there|in|out|up|over|past)\b)|(?:make|made) (?:a|the|that) motion)\b/iu;

/** The chair repeats a motion: "It's been moved by", "Savas has moved to". */
const motionRepeated =
  /\b(?:been |has |[’']s )moved\b|\bmoved (?:by|and seconded)\b|\bmotion (?:by|from|was made)\b/iu;

/** The outcome: "Motion passes 4-0", "The amendment is approved". */
const voteResult =
  /\b(?:pass(?:es|ed)?|carr(?:y|ies|ied)|fail(?:s|ed)?|approved|adopted|defeated|unanimous(?:ly)?)\b/iu;

/** An answer nobody gives to anything but a vote. */
const plainVote = /\b(?:aye|nay|yea|absent|abstain)/iu;

/** The most words that can come between a motion and the call to vote. */
const DISCUSSION_WORDS = 120;

/** The most words of one comment on a motion that stay in its block. */
const COMMENT_WORDS = 60;

/** Sentences without an answer that end the search for more of them. */
const GAP_SENTENCES = 5;

/**
 * Follows a vote from the call for it to its result.
 * @param all Every sentence.
 * @param call Which sentence calls for the vote.
 * @returns The vote's last sentence, or null when no vote follows.
 */
function voteEnd(all: Sentence[], call: number): number | null {
  const asked = all[call]!.text;
  const byVoice = /\bin fav/iu.test(asked);
  // Only the result is needed after "All in favor?", since the answers are
  // often too far from a microphone to be heard. Someone can also be "in favor
  // of" a thing with no vote on it.
  const needed = byVoice ? (/\bin fav\w+ of\b/iu.test(asked) ? 1 : 0) : 2;
  let answers = 0;
  let last = call;
  for (let i = call + 1; i < all.length && i - last <= GAP_SENTENCES; i += 1) {
    const { text } = all[i]!;
    const said = readAnswer(text);
    if (
      said &&
      (plainVote.test(said.answer) || isName(said.name || all[i - 1]!.text))
    ) {
      answers += 1;
      last = i;
    } else if (answers >= needed && voteResult.test(text)) {
      return i;
    } else if (answers >= needed && motionMade.test(text)) {
      // The next motion, with no result said for this one.
      break;
    }
  }
  return answers >= Math.max(needed, 1) ? last : null;
}

/**
 * Looks back from the call for a vote to the motion it's on. After a long
 * discussion the vote stands alone, so the people who spoke keep their labels.
 * @param all Every sentence.
 * @param call Which sentence calls for the vote.
 * @param after The first sentence that isn't part of an earlier vote.
 * @returns The vote's first sentence.
 */
function voteStart(all: Sentence[], call: number, after: number): number {
  let words = 0;
  let comment = 0;
  let repeated: number | null = null;
  for (let i = call; i >= after; i -= 1) {
    const { text } = all[i]!;
    if (motionMade.test(text)) {
      // "I move. I move we approve the consent agenda."
      let first = i;
      while (first > after && motionMade.test(all[first - 1]!.text)) first -= 1;
      return first;
    }
    if (motionRepeated.test(text)) repeated = i;
    if (i === call) continue;
    const { turn } = all[i]!;
    words += wordCount(text);
    if (turn !== all[i + 1]!.turn) comment = 0;
    // The chair says more than that when repeating a motion and calling a vote.
    if (turn !== all[call]!.turn && turn !== all[repeated ?? call]!.turn) {
      comment += wordCount(text);
    }
    if (words > DISCUSSION_WORDS || comment > COMMENT_WORDS) break;
  }
  return repeated ?? call;
}

/**
 * Finds each vote in a transcript, from its motion to its result, and each
 * attendance roll call.
 * @param text The transcript, with a new line at each change of speaker.
 * @returns Where each one starts and ends in the text, in order.
 */
export function findVotes(text: string): VoteSpan[] {
  const all = sentences(text);
  const votes: VoteSpan[] = [];
  let after = 0;
  for (let i = 0; i < all.length; i += 1) {
    if (!callForVote.test(all[i]!.text)) continue;
    const roll = attendance(all, i);
    if (roll) {
      const { first, last } = roll;
      votes.push({
        start: all[first]!.start,
        end: all[last]!.end,
        rollCall: true,
      });
      after = last + 1;
      i = last;
      continue;
    }
    const last = voteEnd(all, i);
    if (last === null) continue;
    const first = voteStart(all, i, after);
    votes.push({
      start: all[first]!.start,
      end: all[last]!.end,
      rollCall: false,
    });
    after = last + 1;
    i = last;
  }
  return votes;
}

/**
 * Lays out a vote's words: each name called beside its answer, and the rest as
 * spoken, with a new paragraph where the speaker changes.
 * @param text The vote's words, with a new line at each change of speaker.
 * @param rollCall Whether it takes attendance rather than votes.
 * @returns The vote, in order.
 */
export function voteLines(text: string, rollCall = false): VoteLine[] {
  const pattern = rollCall ? attendanceAnswer : voteAnswer;
  const out: VoteLine[] = [];
  let previousEnd = 0;
  /** A short sentence that is a name if an answer comes next. */
  let name: { text: string; joined: boolean } | null = null;
  const say = (words: string, joined: boolean) => {
    const last = out.at(-1);
    if (joined && last && "text" in last) last.text += ` ${words}`;
    else out.push({ text: words });
  };
  const flush = () => {
    if (name) say(name.text, name.joined);
    name = null;
  };
  for (const s of sentences(text)) {
    const joined = !text.slice(previousEnd, s.start).includes("\n");
    previousEnd = s.end;
    const answer = readAnswer(s.text, pattern);
    // "All those in favor, aye." isn't a name and its answer.
    const said =
      answer && (!answer.name || isName(answer.name)) ? answer : null;
    const called = said?.name || name?.text;
    if (said && called) {
      if (said.name) flush();
      name = null;
      const last = out.at(-1);
      const call = { name: called, answer: said.answer };
      if (last && "calls" in last) last.calls.push(call);
      else out.push({ calls: [call] });
      continue;
    }
    flush();
    if (!said && isName(s.text)) {
      name = { text: s.text, joined };
    } else say(s.text, joined);
  }
  flush();
  return out;
}
