import { getMeeting, getMeetingTranscripts } from "@pma/db";

/**
 * A meeting's transcripts as timestamped paragraphs (#36), with a link into
 * the recording for each paragraph when the transcript is of a YouTube video.
 * @param event The current request; `id` is a meeting TypeID.
 * @returns The meeting's title, date and path, and its transcripts.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const db = useDb(event);
  const [meeting, transcripts] = await Promise.all([
    getMeeting(db, id),
    getMeetingTranscripts(db, id),
  ]);
  if (!meeting) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  return {
    id: meeting.id,
    title: meeting.title,
    startAt: meeting.startAt,
    timeZone: meeting.timeZone,
    path: meetingPath(meeting),
    bodyName: meeting.bodies[0]?.name ?? null,
    transcripts: transcripts.map((t) =>
      Object.assign(t, {
        passages: t.passages.map((p) =>
          Object.assign(p, {
            href: t.youtubeId
              ? `https://www.youtube.com/watch?v=${encodeURIComponent(t.youtubeId)}&t=${Math.floor(p.start / 1000)}s`
              : null,
          }),
        ),
      }),
    ),
  };
});
