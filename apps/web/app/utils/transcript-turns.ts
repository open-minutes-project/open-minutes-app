/**
 * Who said what in a transcript paragraph: from the speaker numbers a
 * transcription worker stores with its lines, or from labels written into the
 * text, such as Zoom's "Speaker 3 (Committee):".
 */

/** A paragraph, as the meeting API returns it. */
export interface TurnPassage {
  /** Milliseconds from the start of the recording. */
  start: number;
  text: string;
  /** The recording at that moment, when it can be linked. */
  href?: string | null;
  /** Who said what, for a transcript with speaker labels. */
  turns?: { speaker: number | null; start: number; text: string }[];
}

/** One speaker's words; `speaker` is null before any label. */
export interface Turn {
  speaker: string | null;
  /** Milliseconds into the recording; null when only the text is labeled. */
  start: number | null;
  text: string;
}

/** A paragraph of the transcript page. */
export interface TranscriptBlock {
  /** Who starts talking here; null while the same person goes on. */
  speaker: string | null;
  start: number | null;
  href: string | null;
  text: string;
}

/**
 * A short capitalized phrase before a colon, not crossing the end of a
 * sentence: maybe a speaker's name.
 */
const candidateLabel = /(?:^|\s)([A-Z][^\s:.?!]*(?: [^\s:.?!]+){0,4}):\s/gu;

/**
 * Finds the speaker labels written into a transcript's text. A short
 * capitalized phrase before a colon counts only if it recurs, so a sentence
 * with a colon isn't taken for a speaker. Paragraphs with stored speakers are
 * skipped.
 * @param passages The transcript's paragraphs.
 * @returns A pattern matching any label, or null if there are none.
 */
export function speakerLabelPattern(passages: TurnPassage[]): RegExp | null {
  const counts = new Map<string, number>();
  for (const p of passages) {
    if (p.turns) continue;
    for (const m of p.text.matchAll(candidateLabel)) {
      counts.set(m[1]!, (counts.get(m[1]!) ?? 0) + 1);
    }
  }
  const labels = [...counts]
    .filter(([, n]) => n >= 3)
    .map(([label]) => label)
    .toSorted((x, y) => y.length - x.length)
    .map((label) => label.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  return labels.length > 0
    ? new RegExp(`(?:^|\\s)(${labels.join("|")}):\\s+`, "u")
    : null;
}

/**
 * Splits a paragraph into turns by speaker, merging a speaker's consecutive
 * turns so the label shows only when the speaker changes.
 * @param passage The paragraph.
 * @param pattern The transcript's written labels, from `speakerLabelPattern`.
 * @returns Each turn's speaker (null before any written label) and words.
 */
export function passageTurns(
  passage: TurnPassage,
  pattern: RegExp | null,
): Turn[] {
  if (passage.turns) {
    return passage.turns.map((t) => ({
      speaker: t.speaker === null ? "Unknown speaker" : `Speaker ${t.speaker}`,
      start: t.start,
      text: t.text,
    }));
  }
  const parts = pattern
    ? passage.text.split(new RegExp(pattern, "gu"))
    : [passage.text];
  const out: Turn[] = [];
  if (parts[0]!.trim()) {
    out.push({ speaker: null, start: passage.start, text: parts[0]!.trim() });
  }
  for (let i = 1; i < parts.length; i += 2) {
    const speaker = parts[i]!;
    const said = parts[i + 1]!.trim();
    const last = out.at(-1);
    if (last?.speaker === speaker) last.text += ` ${said}`;
    else {
      const start = out.length === 0 ? passage.start : null;
      out.push({ speaker, start, text: said });
    }
  }
  return out;
}

/** The end of a sentence at the end of a turn. */
const sentenceEnd = /[.?!]["'”’)]*$/u;

/**
 * Whether a turn picks up in the middle of a sentence.
 * @param text The turn's words.
 * @returns True if it starts with a lowercase letter.
 */
function continues(text: string): boolean {
  return /^\p{Ll}/u.test(text);
}

/**
 * Repairs sentences that speaker labels cut in two. A label can land a word
 * early or late ("Thank" / "you, Chair."), so one stray word goes to whoever
 * said the rest of the sentence, and one or two words inside someone else's
 * unfinished sentence join it. Anything that could be a separate remark, such
 * as an "Aye", keeps its label.
 * @param turns Every turn, in order; changed in place.
 */
function rejoinSentences(turns: Turn[]): void {
  for (let i = 1; i < turns.length - 1; i += 1) {
    const [before, turn, after] = [turns[i - 1]!, turns[i]!, turns[i + 1]!];
    if (
      before.speaker === after.speaker &&
      turn.text.split(/\s+/u).length <= 2 &&
      !sentenceEnd.test(before.text) &&
      !sentenceEnd.test(turn.text) &&
      continues(after.text)
    ) {
      turn.speaker = before.speaker;
    }
  }
  for (let i = 1; i < turns.length; i += 1) {
    const [before, turn] = [turns[i - 1]!, turns[i]!];
    if (
      before.speaker === turn.speaker ||
      sentenceEnd.test(before.text) ||
      !continues(turn.text)
    ) {
      continue;
    }
    // A sentence of one word at the end of a turn: "Go on. Thank".
    const tail = /^(.*[.?!]["'”’)]*)\s+(\S+)$/su.exec(before.text);
    // One word that ends the sentence, with more after it: "poll? Helm."
    const head = /^(\S+[.?!]["'”’)]*)\s+(.+)$/su.exec(turn.text);
    if (tail) {
      before.text = tail[1]!;
      turn.text = `${tail[2]!} ${turn.text}`;
    } else if (head) {
      before.text += ` ${head[1]!}`;
      turn.text = head[2]!;
    }
  }
}

/**
 * The recording at another moment.
 * @param href A paragraph's link into the recording, if any.
 * @param start Milliseconds into the recording.
 * @returns The link with its time changed, or null.
 */
function hrefAt(
  href: string | null | undefined,
  start: number | null,
): string | null {
  if (!href || start === null) return null;
  const url = new URL(href);
  url.searchParams.set("t", `${Math.floor(start / 1000)}s`);
  return url.href;
}

/**
 * Lays a transcript out by speaker: a paragraph for each turn, naming the
 * speaker only when it changes, and a new paragraph where each stored
 * paragraph starts, so links to those keep working. When one person talks
 * across that point, the paragraph waits for their sentence to end.
 * @param passages The transcript's paragraphs, in order.
 * @param pattern The transcript's written labels, from `speakerLabelPattern`.
 * @returns The page's paragraphs.
 */
export function transcriptBlocks(
  passages: TurnPassage[],
  pattern: RegExp | null,
): TranscriptBlock[] {
  const grouped = passages.map((passage) => ({
    passage,
    turns: passageTurns(passage, pattern),
  }));
  if (passages.some((p) => p.turns)) {
    rejoinSentences(grouped.flatMap((g) => g.turns));
  }
  const blocks: TranscriptBlock[] = [];
  let speaker: string | null = null;
  for (const { passage, turns } of grouped) {
    for (const [i, turn] of turns.entries()) {
      const last = blocks.at(-1);
      const same = last !== undefined && turn.speaker === speaker;
      let text = turn.text;
      if (same && i > 0) {
        last.text += ` ${text}`;
        continue;
      }
      if (same && speaker !== null && !sentenceEnd.test(last.text)) {
        const rest = /^(.*?[.?!]["'”’)]*)\s+(.+)$/su.exec(text);
        if (rest) {
          last.text += ` ${rest[1]!}`;
          text = rest[2]!;
        }
      }
      // A paragraph's own start, so links to it find it.
      const start = i === 0 ? passage.start : turn.start;
      blocks.push({
        speaker: same ? null : turn.speaker,
        start: start === last?.start ? null : start,
        href: hrefAt(passage.href, start),
        text,
      });
      speaker = turn.speaker;
    }
  }
  return blocks;
}
