/**
 * Parses WebVTT and SubRip caption files into transcript lines (#36).
 */
import type { TranscriptSegment } from "@pma/db";

/**
 * Parses a `HH:MM:SS.mmm` (or SubRip's `HH:MM:SS,mmm`) timestamp.
 * @param stamp The timestamp; hours may be left out.
 * @returns Milliseconds, or NaN if it isn't one.
 */
export function parseTimestamp(stamp: string): number {
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$/u.exec(
    stamp.trim(),
  );
  if (!match) return Number.NaN;
  const [, h = "0", m = "0", s = "0"] = match;
  const seconds =
    Number(h) * 3600 + Number(m) * 60 + Number(s.replace(",", "."));
  return Math.round(seconds * 1000);
}

/**
 * The text lines of one cue, with tags such as `<c>` and word timings removed.
 * @param lines The cue's lines after its timing line.
 * @returns The non-empty lines.
 */
function cueText(lines: string[]): string[] {
  return lines
    .map((l) =>
      l
        .replaceAll(/<[^>]*>/gu, "")
        .replaceAll("&amp;", "&")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&nbsp;", " ")
        .trim(),
    )
    .filter(Boolean);
}

/**
 * Parses a WebVTT or SubRip caption file. YouTube's automatic captions roll:
 * each cue repeats the line before and adds the next with inline word
 * timings, and short cues restate the finished line. For those only each
 * cue's last line is kept and repeats are dropped, so every line appears once
 * at the time it started.
 * @param text The file's text.
 * @returns The lines in order.
 */
export function parseCaptionFile(text: string): TranscriptSegment[] {
  const rolling = text.includes("<c>");
  const segments: TranscriptSegment[] = [];
  for (const block of text.replaceAll("\r", "").split(/\n{2,}/u)) {
    const lines = block.split("\n");
    const timing = lines.findIndex((l) => l.includes("-->"));
    if (timing < 0) continue;
    const start = parseTimestamp(lines[timing]!.split("-->")[0]!);
    if (Number.isNaN(start)) continue;
    const body = cueText(lines.slice(timing + 1));
    const line = rolling ? (body.at(-1) ?? "") : body.join(" ");
    if (!line) continue;
    if (rolling && line === segments.at(-1)?.text) continue;
    segments.push({ start, text: line });
  }
  return segments;
}
