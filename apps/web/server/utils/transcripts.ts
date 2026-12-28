import { getMeetingTranscripts, type Db } from "@pma/db";

/**
 * The recording at one moment.
 * @param youtubeId The YouTube video, if that's where it is.
 * @param start Milliseconds into it.
 * @returns A link, or null when it isn't on YouTube.
 */
export function recordingHref(
  youtubeId: string | null,
  start: number,
): string | null {
  return youtubeId
    ? `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}&t=${Math.floor(start / 1000)}s`
    : null;
}

/**
 * A meeting's transcripts as timestamped paragraphs, each paragraph linking
 * into the recording at that moment when the recording is a YouTube video,
 * and each named speaker to their page.
 * @param db The database.
 * @param meetingId The meeting.
 * @returns The transcripts, in artifact order.
 */
export async function meetingTranscripts(db: Db, meetingId: string) {
  const transcripts = await getMeetingTranscripts(db, meetingId);
  return transcripts.map((t) =>
    Object.assign(t, {
      speakers: t.speakers.map((s) =>
        Object.assign(s, {
          path: s.personId
            ? personPath({ id: s.personId, name: s.name })
            : null,
        }),
      ),
      passages: t.passages.map((p) =>
        Object.assign(p, {
          href: recordingHref(t.youtubeId, p.start),
        }),
      ),
    }),
  );
}
