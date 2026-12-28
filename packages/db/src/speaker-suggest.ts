/**
 * Suggests who each numbered speaker in a transcript is, from the words of the
 * meeting: the chair calling on someone, thanks when they finish, a motion
 * repeated with its mover's name, and people introducing themselves. Only
 * people the bodies' documents name with an official title, or whom someone
 * named before, are ever suggested, so a public commenter's name never is.
 */
import {
  nameFinder,
  type Mention,
  type SpeakerCandidate,
} from "./speaker-mentions.ts";
import type { TranscriptSegment } from "./transcript-lines.ts";

/** Who a speaker number probably is. */
export interface SpeakerSuggestion extends SpeakerCandidate {
  speaker: number;
  /** How much points to them: `ENOUGH` or more. */
  score: number;
  /** Whether it needs no checking: the documents and the words agree. */
  sure: boolean;
}

/** One speaker's uninterrupted words. */
interface Turn {
  speaker: number | null;
  text: string;
  words: number;
}

/**
 * Points a suggestion needs. No one cue gives as many, except someone saying
 * their own name, or opening a meeting the minutes say they ran.
 */
const ENOUGH = 4;

/**
 * Points that, with the name in the meeting's own documents, count as sure:
 * a person needn't check. The minutes saying who ran the meeting is enough.
 */
const SURE = 6;

/** How many times the points of the runner-up a suggestion needs. */
const LEAD = 3;

/** The fewest words that count as someone taking the floor. */
const FLOOR_WORDS = 12;

/** What can follow a name when someone is given the floor. */
const invitation =
  /^[\s,.?!]*(?:(?:please|go(?: right)? ahead|you(?:[’']re| are) (?:up|next)|you have the floor|comments?|questions?|did you have (?:comments?|(?:additional )?questions?)(?: first)?|and then|yeah|yes|uh|um)[\s,.?!]*)*$/iu;

/** Thanks, at the start of what someone says next. */
const thanks =
  /^(?:(?:all right|okay|ok|great|perfect|well|yes|and|uh|um|sorry)[\s,.]+)*(?:thank you|thanks)(?: (?:very|so) much)?[\s,.]+(?:(?:uh|um)[\s,.]+)?$/iu;

/** What comes before a name that isn't being given the floor yet. */
const notNow =
  /\b(?:thank you|thanks|appreciate(?: it| that)?|followed by|(?:and )?then|with|by|from|to|for|of)[\s,.]*(?:(?:uh|um)[\s,.]+)?$/iu;

/** The chair opening a meeting. */
const opening = /\bcall(?:ing)?\b.{0,80}\bto order\b|\bwill come to order\b/iu;

/** Titles of whoever runs a meeting. */
const presiding = /^(?:board )?(?:chair|president)/iu;

/** Someone saying who they are, up to the name. */
const introduction =
  /(?:\bmy name is|\bI[’']m|\bI am|\bthis is)[\s,]+(?:(?:uh|um),?\s+)?$/iu;

/** The start of a motion or a second. */
const moves =
  /\b(?:so moved|I(?:[’']ll|[’']d like to| will| would like to)?,?(?: (?:uh|um),?)? (?:move|make (?:a|the) motion))\b/iu;
const seconds = /\bsecond(?:ed)?\b/iu;

/**
 * Joins lines into turns.
 * @param segments The lines.
 * @returns Each speaker's turns, in order.
 */
function toTurns(segments: TranscriptSegment[]): Turn[] {
  const turns: Turn[] = [];
  for (const { text, speaker = null } of segments) {
    const last = turns.at(-1);
    if (last && last.speaker === speaker) last.text += ` ${text}`;
    else turns.push({ speaker, text, words: 0 });
  }
  for (const turn of turns) turn.words = turn.text.split(/\s+/u).length;
  return turns;
}

/**
 * Suggests who speakers are. Each cue gives a person points for a number;
 * naming someone else with a title takes a few away, since people rarely do
 * that to themselves. A name is suggested only when several cues agree and
 * nobody else comes close, for the number and for the person.
 * @param segments The transcript's lines, in order.
 * @param people Who may be speaking.
 * @returns At most one suggestion for each number and each person.
 */
export function suggestSpeakers(
  segments: TranscriptSegment[],
  people: SpeakerCandidate[],
): SpeakerSuggestion[] {
  if (people.length === 0) return [];
  const turns = toTurns(segments);
  const find = nameFinder(people);
  const points = new Map<number, number[]>();
  const give = (speaker: number | null, person: number, n: number) => {
    if (speaker === null) return;
    const row = points.get(speaker) ?? people.map(() => 0);
    row[person]! += n;
    points.set(speaker, row);
  };
  const opener = turns.slice(0, 40).find((t) => opening.test(t.text));
  const chair = whoOpens(people);
  if (opener && chair) give(opener.speaker, chair.person, chair.points);
  for (const [i, turn] of turns.entries()) {
    const said = find(turn.text);
    const before = turns[i - 1];
    const next = turns[i + 1];
    for (const m of said) {
      const lead = turn.text.slice(0, m.start);
      if (introduction.test(lead)) give(turn.speaker, m.person, 4);
      else give(turn.speaker, m.person, -1);
      if (before && before.words >= FLOOR_WORDS && thanks.test(lead)) {
        give(before.speaker, m.person, 2);
      }
    }
    const last = said.at(-1);
    if (
      last &&
      next &&
      !notNow.test(turn.text.slice(0, last.start)) &&
      invitation.test(turn.text.slice(last.end))
    ) {
      // An answer to a roll call counts for little: labels are least certain
      // on one word.
      give(next.speaker, last.person, next.words >= FLOOR_WORDS ? 3 : 0.5);
    }
    creditMotion(turns, i, said, give);
  }
  return settle(points, people);
}

/**
 * Finds who should be opening the meeting.
 * @param people Who may be speaking.
 * @returns Whoever the minutes say ran it, which is enough alone; or its only
 *   chair, which isn't, since a vice chair may be standing in.
 */
function whoOpens(
  people: SpeakerCandidate[],
): { person: number; points: number } | null {
  const presided = people.flatMap((p, i) => (p.presided ? [i] : []));
  if (presided.length > 0) {
    return presided.length === 1
      ? { person: presided[0]!, points: SURE }
      : null;
  }
  const chairs = people.flatMap((p, i) =>
    presiding.test(p.role ?? "") ? [i] : [],
  );
  return chairs.length === 1 ? { person: chairs[0]!, points: 3 } : null;
}

/**
 * Credits a motion the chair repeats ("Commissioner Helm has moved to…, it's
 * been seconded by Commissioner Schrader") to whoever just made it.
 * @param turns Every turn.
 * @param i The turn that may repeat a motion.
 * @param said The people it names.
 * @param give Gives a number points for a person.
 */
function creditMotion(
  turns: Turn[],
  i: number,
  said: Mention[],
  give: (speaker: number | null, person: number, n: number) => void,
): void {
  const { text } = turns[i]!;
  for (const m of said) {
    const after = text.slice(m.end, m.end + 30);
    const lead = text.slice(Math.max(0, m.start - 25), m.start);
    const moved =
      /^\s+(?:has |have )?moved\b/iu.test(after) ||
      /\bmoved by\s*$/iu.test(lead);
    const seconded =
      /^\s+(?:has |have |will )?second/iu.test(after) ||
      /\bseconded by\s*$/iu.test(lead);
    if (!moved && !seconded) continue;
    const cue = moved ? moves : seconds;
    const from = turns
      .slice(Math.max(0, i - 4), i)
      .findLast((t) => cue.test(t.text));
    // A turn that holds both the motion and the second has mixed voices.
    if (from && !(moves.test(from.text) && seconds.test(from.text))) {
      give(from.speaker, m.person, 1.5);
    }
  }
}

/**
 * Picks the clear winners.
 * @param points Each speaker's points for each person.
 * @param people Who may be speaking.
 * @returns The suggestions, by speaker number.
 */
function settle(
  points: Map<number, number[]>,
  people: SpeakerCandidate[],
): SpeakerSuggestion[] {
  const out: SpeakerSuggestion[] = [];
  for (const [speaker, row] of points) {
    for (const [person, score] of row.entries()) {
      const rivals = [
        ...row.filter((_, other) => other !== person),
        ...[...points]
          .filter(([other]) => other !== speaker)
          .map(([, others]) => others[person]!),
      ];
      if (score >= ENOUGH && score >= LEAD * Math.max(0, ...rivals)) {
        const who = people[person]!;
        const sure = who.listed === true && score >= SURE;
        out.push({ ...who, speaker, score, sure });
      }
    }
  }
  return out.toSorted((a, b) => a.speaker - b.speaker);
}
