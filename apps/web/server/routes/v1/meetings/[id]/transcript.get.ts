import { getMeeting, getMeetingTranscripts, passagesInRange } from "@pma/db";

import { passageHref } from "../../../../../app/utils/transcript-anchors";

/**
 * Validate both bounds before reading any transcript.
 * @param query Parameters accepted by the transcript route.
 * @returns A half-open range in milliseconds, or null for full access.
 */
function recordingRange(query: Record<string, string>) {
  const { start, end } = query;
  if (start === undefined && end === undefined) return null;
  const from = Number(start),
    to = Number(end);
  if (
    !start ||
    !end ||
    !/^\d+$/u.test(start) ||
    !/^\d+$/u.test(end) ||
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    to <= from ||
    to - from > 600_000
  ) {
    throw createError({
      statusCode: 400,
      statusMessage:
        "Use start and end in milliseconds, up to ten minutes apart",
    });
  }
  return { start: from, end: to };
}

export default defineEventHandler(async (event) => {
  const query = publicQuery(event, ["page", "artifactId", "start", "end"]);
  const { page = "1", artifactId } = query;
  const range = recordingRange(query);
  const db = useDb(event);
  const m = publicRecord(
    await getMeeting(db, getRouterParam(event, "id") ?? ""),
  );
  const transcripts = await getMeetingTranscripts(db, m.id, artifactId);
  const t = publicRecord(transcripts[0]);
  const labels = publicSpeakerLabels(t.speakers);
  const selected = range
    ? passagesInRange(t.passages, range.start, range.end)
    : t.passages;
  const url = siteOrigin(event) + meetingPath(m);
  const pageSize = 100;
  const passages = selected.slice(
    (Number(page) - 1) * pageSize,
    Number(page) * pageSize,
  );
  return {
    meetingId: m.id,
    url,
    artifactId: t.artifactId,
    provenance: t.provenance,
    speakers: [...labels.values()],
    total: selected.length,
    ...(range ? { range } : {}),
    page: Number(page),
    pageSize,
    passages: passages.map((p) => ({
      start: p.start,
      text: p.text,
      turns: publicTurns(p.turns, labels),
      url: passageHref(url, t.artifactId, p.start),
      recordingUrl: recordingHref(t.youtubeId, p.start),
    })),
  };
});
