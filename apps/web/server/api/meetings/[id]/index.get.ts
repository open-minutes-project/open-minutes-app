import { getMeeting, listCorrections } from "@pma/db";

/**
 * One meeting with its transcripts, bodies, agenda and artifacts.
 * @param event The current request; `id` is a meeting TypeID.
 * @returns The meeting, with canonical paths for every linked record, and
 *   the corrections people made to it and the recordings its page can play.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const db = useDb(event);
  const [meeting, corrections, transcripts] = await Promise.all([
    getMeeting(db, id),
    listCorrections(db, id),
    meetingTranscripts(db, id),
  ]);
  if (!meeting) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  return Object.assign(meeting, {
    path: meetingPath(meeting),
    corrections,
    transcripts,
    recordings: playableRecordings(meeting.artifacts),
    rescheduledTo: meeting.rescheduledTo
      ? Object.assign(meeting.rescheduledTo, {
          path: meetingPath(meeting.rescheduledTo),
        })
      : null,
    bodies: meeting.bodies.map((b) =>
      Object.assign(b, {
        path: bodyPath(b),
        jurisdiction: Object.assign(b.jurisdiction, {
          path: jurisdictionPath(b.jurisdiction),
        }),
      }),
    ),
    agendaItems: meeting.agendaItems.map((i) =>
      Object.assign(i, {
        body: i.body ? Object.assign(i.body, { path: bodyPath(i.body) }) : null,
      }),
    ),
  });
});
