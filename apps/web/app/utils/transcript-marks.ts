import { formatOffset } from "./labels.ts";

/**
 * Points in a transcript to jump to: every 15 minutes, or every 30 for
 * meetings over three hours, each landing on the first paragraph from then.
 * @param passages The transcript's paragraphs.
 * @returns Each mark's label and the paragraph's start.
 */
export function transcriptMarks(
  passages: { start: number }[],
): { label: string; start: number }[] {
  const first = passages[0]?.start ?? 0;
  const end = passages.at(-1)?.start ?? 0;
  const step = (end > 3 * 3_600_000 ? 30 : 15) * 60_000;
  const out: { label: string; start: number }[] = [];
  // The first mark comes after the opening paragraph, which is just below.
  for (
    let mark = Math.floor(first / step) * step + step;
    mark <= end;
    mark += step
  ) {
    const p = passages.find((x) => x.start >= mark);
    if (p && out.at(-1)?.start !== p.start) {
      out.push({ label: formatOffset(mark), start: p.start });
    }
  }
  return out.length > 1 ? out : [];
}
