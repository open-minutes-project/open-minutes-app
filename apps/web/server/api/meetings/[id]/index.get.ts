import {
  getMeeting,
  getMeetingNeighbors,
  listCorrections,
  type Db,
  type MeetingDetail,
  type MeetingNeighbor,
} from "@pma/db";

/**
 * Adds a neighboring meeting's canonical path.
 * @param meeting The neighbor, if there is one.
 * @returns The neighbor with its path, or null.
 */
function withPath(meeting: MeetingNeighbor | null) {
  return meeting && Object.assign(meeting, { path: meetingPath(meeting) });
}

/**
 * The convening body's meetings either side of a cancelled one.
 * @param db The database.
 * @param meeting The meeting.
 * @returns The neighbors with their paths, or null for any other meeting.
 */
async function neighborsOf(db: Db, meeting: MeetingDetail) {
  const convening = meeting.bodies[0];
  if (meeting.status !== "cancelled" || !convening) return null;
  const { previous, next } = await getMeetingNeighbors(
    db,
    convening.id,
    meeting.startAt,
  );
  return { previous: withPath(previous), next: withPath(next) };
}

/**
 * One meeting with its transcripts, bodies, agenda and artifacts.
 * @param event The current request; `id` is a meeting TypeID.
 * @returns The meeting, with canonical paths for every linked record, and
 *   the corrections people made to it, the recordings its page can play and,
 *   if it was cancelled, the meetings either side of it.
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
  const neighbors = await neighborsOf(db, meeting);
  return Object.assign(meeting, {
    neighbors,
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
