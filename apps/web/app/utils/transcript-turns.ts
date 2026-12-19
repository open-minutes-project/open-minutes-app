/**
 * Who said what in a transcript paragraph: from the speaker numbers a
 * transcription worker stores with its lines, or from labels written into the
 * text, such as Zoom's "Speaker 3 (Committee):".
 */

/** A paragraph, as the meeting API returns it. */
export interface TurnPassage {
  text: string;
  /** Who said what, for a transcript with speaker labels. */
  turns?: { speaker: number | null; text: string }[];
}

/** One speaker's words; `speaker` is null before any label. */
export interface Turn {
  speaker: string | null;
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
 * @returns Each turn's speaker (null before any label) and words.
 */
export function passageTurns(
  passage: TurnPassage,
  pattern: RegExp | null,
): Turn[] {
  if (passage.turns) {
    return passage.turns.map((t) => ({
      speaker: t.speaker === null ? null : `Speaker ${t.speaker}`,
      text: t.text,
    }));
  }
  const parts = pattern
    ? passage.text.split(new RegExp(pattern, "gu"))
    : [passage.text];
  const out: Turn[] = [];
  if (parts[0]!.trim()) out.push({ speaker: null, text: parts[0]!.trim() });
  for (let i = 1; i < parts.length; i += 2) {
    const speaker = parts[i]!;
    const said = parts[i + 1]!.trim();
    const last = out.at(-1);
    if (last?.speaker === speaker) last.text += ` ${said}`;
    else out.push({ speaker, text: said });
  }
  return out;
}
