import { formatOffset } from "./labels.ts";

/** An agenda item whose start in this transcript was given or verified. */
export interface TimedItem {
  title: string;
  /** Its stored offset, in ms. */
  offset: number;
  /** The start of the paragraph it lands on. */
  passage: number;
}

/** A place to jump to. */
export interface TranscriptMark {
  /** Such as "1:15:00". */
  label: string;
  /** The start of the paragraph it lands on. */
  start: number;
  /** The agenda item that starts there. */
  title?: string;
}

/**
 * Points in a transcript to jump to, in order. Agenda items with known times
 * come by name. Every 15 minutes, or every 30 for meetings over three hours,
 * comes by the clock, unless an item starts before the next. Times are never
 * guessed.
 * @param passages The transcript's paragraphs.
 * @param items The agenda items with a time in this transcript.
 * @returns Each mark, landing on the first paragraph from then.
 */
export function transcriptMarks(
  passages: { start: number }[],
  items: readonly TimedItem[] = [],
): TranscriptMark[] {
  const first = passages[0]?.start ?? 0;
  const end = passages.at(-1)?.start ?? 0;
  const step = (end > 3 * 3_600_000 ? 30 : 15) * 60_000;
  const marks: (TranscriptMark & { at: number })[] = items.map((item) => ({
    label: formatOffset(item.offset),
    start: item.passage,
    title: item.title,
    at: item.offset,
  }));
  const clock: typeof marks = [];
  // The first mark comes after the opening paragraph, which is just below.
  for (
    let mark = Math.floor(first / step) * step + step;
    mark <= end;
    mark += step
  ) {
    if (items.some((i) => i.offset >= mark && i.offset < mark + step)) continue;
    const p = passages.find((x) => x.start >= mark);
    if (p && clock.at(-1)?.start !== p.start) {
      clock.push({ label: formatOffset(mark), start: p.start, at: mark });
    }
  }
  if (items.length === 0 && clock.length < 2) return [];
  return [...marks, ...clock]
    .toSorted((a, b) => a.at - b.at)
    .map(({ label, start, title }) =>
      title ? { label, start, title } : { label, start },
    );
}
