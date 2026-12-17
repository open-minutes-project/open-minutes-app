/**
 * Stable addresses for transcript paragraphs. A paragraph is named by its
 * transcript's artifact ID and its start in milliseconds, so a link keeps
 * working when transcripts are added, removed or reordered. The selected
 * transcript travels in the `transcript` query parameter, so a link works
 * without JavaScript too.
 */

/** The parts of a transcript these helpers need. */
export interface AnchoredTranscript {
  artifactId: string;
  passages: { start: number }[];
}

/**
 * The element ID of one paragraph.
 * @param artifactId The transcript's artifact ID.
 * @param start The paragraph's start, in ms.
 * @returns Such as `t-artifact_01…-65000`.
 */
export function passageAnchor(artifactId: string, start: number): string {
  return `t-${artifactId}-${start}`;
}

/**
 * Reads a paragraph's element ID, in the current form or the older one that
 * numbered transcripts by position (`t-0-65000`).
 * @param id An element ID, without `#`.
 * @returns The transcript (by artifact ID or position) and start, or null.
 */
export function parsePassageAnchor(
  id: string,
):
  | { artifactId: string; start: number }
  | { index: number; start: number }
  | null {
  const legacy = /^t-(\d+)-(\d+)$/u.exec(id);
  if (legacy) return { index: Number(legacy[1]), start: Number(legacy[2]) };
  const current = /^t-(artifact_[0-7][0-9a-z]{25})-(\d+)$/u.exec(id);
  return current
    ? { artifactId: current[1]!, start: Number(current[2]) }
    : null;
}

/**
 * The transcript to show: the one asked for, or else the first in the
 * existing order.
 * @param transcripts The meeting's transcripts, in artifact order.
 * @param requested An artifact ID, such as from the `transcript` parameter.
 * @returns The transcript, or undefined when there are none.
 */
export function pickTranscript<T extends AnchoredTranscript>(
  transcripts: readonly T[],
  requested: unknown,
): T | undefined {
  return transcripts.find((t) => t.artifactId === requested) ?? transcripts[0];
}

/**
 * A link to one paragraph that selects its transcript.
 * @param path The meeting's path.
 * @param artifactId The transcript's artifact ID.
 * @param start The paragraph's start, in ms.
 * @returns Such as `/meetings/…?transcript=artifact_…#t-artifact_…-65000`.
 */
export function passageHref(
  path: string,
  artifactId: string,
  start: number,
): string {
  return `${path}?transcript=${encodeURIComponent(artifactId)}#${passageAnchor(artifactId, start)}`;
}

/**
 * Where an agenda item's discussion starts: the first paragraph at or after
 * its stored offset, in the transcript the offset was recorded against.
 * @param start The item's stored transcript and offset, if any.
 * @param start.artifactId The transcript's artifact ID.
 * @param start.offset Milliseconds into that transcript.
 * @param transcripts The meeting's transcripts.
 * @returns The transcript, the stored offset and the paragraph's start; null
 *   when the transcript is gone or ends before the offset.
 */
export function agendaItemStart(
  start: { artifactId: string; offset: number } | null,
  transcripts: readonly AnchoredTranscript[],
): { artifactId: string; offset: number; passage: number } | null {
  if (!start || !Number.isInteger(start.offset) || start.offset < 0) {
    return null;
  }
  const transcript = transcripts.find((t) => t.artifactId === start.artifactId);
  const passage = transcript?.passages.find((p) => p.start >= start.offset);
  return passage
    ? {
        artifactId: start.artifactId,
        offset: start.offset,
        passage: passage.start,
      }
    : null;
}
