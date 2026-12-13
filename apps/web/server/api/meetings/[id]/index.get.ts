import { getMeeting } from "@pma/db";

/**
 * One meeting with its bodies, agenda and artifacts.
 * @param event The current request; `id` is a meeting TypeID.
 * @returns The meeting, with canonical paths for every linked record.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const meeting = await getMeeting(useDb(event), id);
  if (!meeting) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  return Object.assign(meeting, {
    path: meetingPath(meeting),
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
