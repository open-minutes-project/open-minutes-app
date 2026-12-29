import {
  downloadMeetingIds,
  getMeeting,
  getMeetingTranscripts,
  meetingsPerDownload,
  parseTypeId,
  type Db,
} from "@pma/db";
import type { H3Event } from "h3";

const changed = () =>
  createError({
    statusCode: 409,
    statusMessage: "Download changed. Refresh the index.",
  });

/**
 * Export the same public fields as a meeting lookup with all available
 * transcript passages. Keep the speaker evidence beside each turn.
 * @param db The archive.
 * @param id Meeting ID.
 * @param origin Canonical site origin.
 * @returns One complete meeting with transcript links.
 */
async function downloadMeeting(db: Db, id: string, origin: string) {
  const meeting = await getMeeting(db, id);
  if (!meeting) throw changed();
  const detail = publicMeetingDetail(meeting, origin);
  const transcripts = await getMeetingTranscripts(db, id);
  return {
    ...detail,
    transcripts: transcripts.map((t) => publicTranscriptDetail(t, detail.url)),
  };
}

/**
 * Validate the bounds from an index link before reading the database.
 * @param event A download request.
 * @returns A bounded range of meeting IDs for a single year.
 */
function readPart(event: H3Event) {
  const { year, first, last, count } = publicQuery(event, [
    "year",
    "first",
    "last",
    "count",
  ]);
  if (
    !year ||
    !first ||
    !last ||
    !count ||
    !parseTypeId(first, "meeting") ||
    !parseTypeId(last, "meeting") ||
    first > last ||
    !/^[1-9]\d*$/u.test(count) ||
    Number(count) > meetingsPerDownload
  )
    throw createError({
      statusCode: 400,
      statusMessage: "Use a file URL from /v1/downloads",
    });
  return { year, first, last, count: Number(count) };
}

export default defineEventHandler(async (event) => {
  const part = readPart(event);
  const { year, first } = part;
  const db = useDb(event);
  const ids = await downloadMeetingIds(db, part);
  if (!ids) throw changed();
  const generatedAt = new Date().toISOString();
  const origin = siteOrigin(event);
  // Process in pairs to limit concurrent database reads for large transcripts.
  const meetings = [];
  for (let i = 0; i < ids.length; i += 2) {
    // oxlint-disable-next-line no-await-in-loop
    const pair = await Promise.all(
      ids.slice(i, i + 2).map((id) => downloadMeeting(db, id, origin)),
    );
    meetings.push(...pair);
  }
  setResponseHeader(
    event,
    "content-disposition",
    `attachment; filename="open-minutes-v1-${year}-${first}-${generatedAt.slice(0, 10)}.json"`,
  );
  return {
    schemaVersion: 1,
    generatedAt,
    year,
    count: meetings.length,
    meetings,
  };
});
