import { getMeetingTranscripts, type Db } from "@pma/db";

/**
 * A meeting's transcripts as timestamped paragraphs, each paragraph linking
 * into the recording at that moment when the recording is a YouTube video.
 * @param db The database.
 * @param meetingId The meeting.
 * @returns The transcripts, in artifact order.
 */
export async function meetingTranscripts(db: Db, meetingId: string) {
  const transcripts = await getMeetingTranscripts(db, meetingId);
  return transcripts.map((t) =>
    Object.assign(t, {
      passages: t.passages.map((p) =>
        Object.assign(p, {
          href: t.youtubeId
            ? `https://www.youtube.com/watch?v=${encodeURIComponent(t.youtubeId)}&t=${Math.floor(p.start / 1000)}s`
            : null,
        }),
      ),
    }),
  );
}
