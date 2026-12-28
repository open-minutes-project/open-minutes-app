/**
 * Turning typed words into FTS5 queries, and marked FTS5 output into runs of
 * text.
 */

/** A run of text, marked when it matched the query. */
export interface TextSegment {
  text: string;
  match: boolean;
}

// Markers around matches. Control characters never occur in indexed text.
export const open = "\u0002";
export const close = "\u0003";

/**
 * Turns what a visitor typed into an FTS5 query, so that operators and
 * punctuation in their input can't break it. Each space-separated word, or
 * each double-quoted phrase, becomes a phrase that must appear; a word with
 * punctuation such as "Z0155-26" stays one phrase.
 * @param input The words typed.
 * @returns An FTS5 query, or `null` when there's nothing to search for.
 */
export function toMatchQuery(input: string): string | null {
  const phrases: string[] = [];
  for (const [, quoted, bare] of input.matchAll(/"([^"]*)"?|(\S+)/gu)) {
    const words = (quoted ?? bare ?? "").match(/[\p{L}\p{N}]+/gu);
    if (words) phrases.push(`"${words.join(" ")}"`);
  }
  return phrases.length > 0 ? phrases.join(" ") : null;
}

/**
 * Splits text returned by FTS5 `highlight` or `snippet` into runs.
 * @param marked Text with matches between the open and close markers.
 * @returns Runs in order, empty ones left out.
 */
export function toSegments(marked: string): TextSegment[] {
  const segments: TextSegment[] = [];
  for (const [i, part] of marked.split(open).entries()) {
    const [inside, after] = i === 0 ? [undefined, part] : part.split(close, 2);
    if (inside) segments.push({ text: inside, match: true });
    if (after) segments.push({ text: after, match: false });
  }
  return segments;
}

/**
 * Cuts highlighted text to a shorter version of itself.
 * @param segments The full text's runs.
 * @param text What to keep.
 * @returns Runs spelling `text`: cut to it when the full text starts with it,
 *   or else without highlights, since the words that matched aren't shown.
 */
export function trimSegments(
  segments: TextSegment[],
  text: string,
): TextSegment[] {
  const full = segments.map((s) => s.text).join("");
  if (!full.startsWith(text)) return [{ text, match: false }];
  const kept: TextSegment[] = [];
  let left = text.length;
  for (const s of segments) {
    if (left <= 0) break;
    kept.push({ text: s.text.slice(0, left), match: s.match });
    left -= s.text.length;
  }
  return kept;
}
