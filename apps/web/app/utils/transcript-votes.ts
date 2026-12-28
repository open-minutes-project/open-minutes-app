/**
 * Finds motions and votes in a transcript's words, so the page can show each
 * in a block of its own without speaker labels: software often mixes up the
 * voices in quick votes. Public bodies word their votes differently, so a vote
 * counts only when someone calls for it and answers follow; anything else is
 * left as it was.
 */

/** A name called in a vote, with the answer to it. */
export interface VoteCall {
  name: string;
  answer: string;
}

/** Part of a vote: words as spoken, or names called one after another. */
export type VoteLine = { text: string } | { calls: VoteCall[] };

/** A sentence and where it is in the text searched. */
interface Sentence {
  start: number;
  end: number;
  text: string;
  /** Which turn it starts in, counting changes of speaker. */
  turn: number;
}

/** Someone asks for the vote: "please call the poll", "all in favor". */
const callForVote =
  /\b(?:call|take|do|have|need)\b[^.?!]{0,40}\b(?:roll|poll|vote)\b|\broll[- ]call\b|\ball (?:of )?(?:those |you )?in fav(?:or|our)\b|\bplease vote\b/iu;

/** A motion made in the first person: "I move to approve", "So moved". */
const motionMade =
  /\bso moved\b|\bI(?:[’']ll|[’']d| will| would)?(?:,? (?:uh|um|now|also|therefore|so|hereby|like to|I),?)* (?:move(?! (?:on|forward|back|around|here|there|in|out|up|over|past)\b)|(?:make|made) (?:a|the|that) motion)\b/iu;

/** The chair repeats a motion: "It's been moved by", "Savas has moved to". */
const motionRepeated =
  /\b(?:been |has |[’']s )moved\b|\bmoved (?:by|and seconded)\b|\bmotion (?:by|from|was made)\b/iu;

/** The outcome: "Motion passes 4-0", "The amendment is approved". */
const voteResult =
  /\b(?:pass(?:es|ed)?|carr(?:y|ies|ied)|fail(?:s|ed)?|approved|adopted|defeated|unanimous(?:ly)?)\b/iu;

/** An answer at the end of a short sentence: "Aye.", "Zimmerman absent." */
const voteAnswer =
  /^(?:(.*[^\s,]),?\s+)?((?:aye|yes|yea|nay|no|absent|abstain(?:s|ed|ing)?|recused?))[.?!,]*$/iu;

/** An answer nobody gives to anything but a vote. */
const plainVote = /\b(?:aye|nay|yea|absent|abstain)/iu;

/** A name called with a title: "Commissioner Savas". */
const titledName =
  /\b(?:chair|commissioner|council(?:l?or|member)|director|mayor|member|president|supervisor|trustee)\b/iu;

/** A name called alone: "Zimmerman?" */
const plainName =
  /^(?!Okay|Thanks|Sure|Great|Right|Opposed)(?:\p{Lu}[\p{L}.'’-]*[\s,?.]*)+$/u;

/** The most words that can come between a motion and the call to vote. */
const DISCUSSION_WORDS = 120;

/** The most words of one comment on a motion that stay in its block. */
const COMMENT_WORDS = 60;

/** Sentences without an answer that end the search for more of them. */
const GAP_SENTENCES = 5;

/** The most words in a name called, such as "And Vice Chair Van Der Berg". */
const NAME_WORDS = 6;

/**
 * Where a sentence ends: at its punctuation, unless that follows a title or an
 * initial, or at a new line, which marks a change of speaker. A label can land
 * a word early or late, so a new line after a title ("Commissioner / Helm?") or
 * inside a sentence ("I / believe") doesn't end one; an answer still stands
 * alone ("Commissioner Helm / aye").
 */
const sentenceBreak =
  /(?<!\b(?:Mr|Mrs|Ms|Dr|St|Jr|[A-HJ-Z]))[.?!]["'”’)]*(?=\s|$)|(?<!\b(?:Mr\.|Mrs\.|Ms\.|Dr\.|Commissioner|Council(?:l?or|member)|Director|Mayor))\n(?!(?!(?:aye|yes|yea|nay|no|absent|abstain)\b)\p{Ll})|$/gu;

/**
 * Splits text into sentences.
 * @param text The text.
 * @returns Each sentence and its place.
 */
function sentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  let start = 0;
  let turn = 0;
  for (const m of text.matchAll(sentenceBreak)) {
    const stop = m.index + m[0].length;
    const raw = text.slice(start, stop);
    const said = raw.trim();
    if (said) {
      const from = start + raw.indexOf(said);
      turn += text.slice(out.at(-1)?.start ?? 0, from).split("\n").length - 1;
      out.push({
        start: from,
        end: from + said.length,
        text: said.replaceAll(/\s+/gu, " "),
        turn,
      });
    }
    start = stop;
  }
  return out;
}

/**
 * Counts words.
 * @param text The text.
 * @returns How many it has.
 */
function wordCount(text: string): number {
  return text.split(/\s+/u).filter(Boolean).length;
}

/**
 * Reads an answer to a vote from a sentence.
 * @param text The sentence.
 * @returns The answer and any name said with it, or null.
 */
function readAnswer(text: string): { name: string; answer: string } | null {
  const m = voteAnswer.exec(text);
  if (!m) return null;
  const name = m[1] ?? "";
  if (wordCount(name) > NAME_WORDS) return null;
  return { name, answer: text.slice(name.length).replace(/^[,\s]+/u, "") };
}

/**
 * Whether a sentence is a name called in a vote.
 * @param text The sentence, or the part of it before an answer.
 * @returns True for a title and name, or capitalized words alone.
 */
function isName(text: string): boolean {
  return (
    wordCount(text) <= NAME_WORDS &&
    (titledName.test(text) || plainName.test(text))
  );
}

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
 * Finds each vote in a transcript, from its motion to its result.
 * @param text The transcript, with a new line at each change of speaker.
 * @returns Where each vote starts and ends in the text, in order.
 */
export function findVotes(text: string): { start: number; end: number }[] {
  const all = sentences(text);
  const votes: { start: number; end: number }[] = [];
  let after = 0;
  for (let i = 0; i < all.length; i += 1) {
    if (!callForVote.test(all[i]!.text)) continue;
    const last = voteEnd(all, i);
    if (last === null) continue;
    const first = voteStart(all, i, after);
    votes.push({ start: all[first]!.start, end: all[last]!.end });
    after = last + 1;
    i = last;
  }
  return votes;
}

/**
 * Lays out a vote's words: each name called beside its answer, and the rest as
 * spoken, with a new paragraph where the speaker changes.
 * @param text The vote's words, with a new line at each change of speaker.
 * @returns The vote, in order.
 */
export function voteLines(text: string): VoteLine[] {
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
    const answer = readAnswer(s.text);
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
