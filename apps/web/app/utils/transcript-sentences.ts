/**
 * Splits a transcript into sentences and reads the short ones that make up a
 * vote or a roll call: names called, and answers to them.
 */

/** A sentence and where it is in the text searched. */
export interface Sentence {
  start: number;
  end: number;
  text: string;
  /** Which turn it starts in, counting changes of speaker. */
  turn: number;
}

/** Someone asks for the vote: "please call the poll", "all in favor". */
export const callForVote =
  /\b(?:call|take|do|have|need)\b[^.?!]{0,40}\b(?:roll|poll|vote)\b|\broll[- ]call\b|\ball (?:of )?(?:those |you )?in fav(?:or|our)\b|\bplease vote\b/iu;

/** An answer at the end of a short sentence: "Aye.", "Zimmerman absent." */
export const voteAnswer =
  /^(?:(.*[^\s,]),?\s+)?((?:aye|yes|yea|nay|no|absent|abstain(?:s|ed|ing)?|recused?))[.?!,]*$/iu;

/** A name called with a title: "Commissioner Savas". */
const titledName =
  /\b(?:chair|commissioner|council(?:l?or|member)|director|mayor|member|president|supervisor|trustee)\b/iu;

/** A name called alone: "Zimmerman?" */
const plainName =
  /^(?!Okay|Thanks|Sure|Great|Right|Opposed)(?:\p{Lu}[\p{L}.'’-]*[\s,?.]*)+$/u;

/** The most words in a name called, such as "And Vice Chair Van Der Berg". */
export const NAME_WORDS = 6;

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
export function sentences(text: string): Sentence[] {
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
export function wordCount(text: string): number {
  return text.split(/\s+/u).filter(Boolean).length;
}

/**
 * Reads an answer to a vote or roll call from a sentence.
 * @param text The sentence.
 * @param pattern The answers to look for.
 * @returns The answer and any name said with it, or null.
 */
export function readAnswer(
  text: string,
  pattern = voteAnswer,
): { name: string; answer: string } | null {
  const m = pattern.exec(text);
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
export function isName(text: string): boolean {
  return (
    wordCount(text) <= NAME_WORDS &&
    (titledName.test(text) || plainName.test(text))
  );
}
