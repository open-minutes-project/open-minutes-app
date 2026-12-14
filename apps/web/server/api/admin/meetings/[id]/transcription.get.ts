import { getMeetingTranscriptionState } from "@pma/db";

import { meetingPath } from "../../../../utils/paths";

/**
 * A meeting's transcript state and latest targeted transcription request.
 * @param event The current request; `id` is a meeting TypeID.
 * @returns The state with the meeting's canonical path.
 */
export default defineEventHandler(async (event) => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  setResponseHeader(event, "cache-control", "no-store");
  const state = await getMeetingTranscriptionState(
    useDb(event),
    getRouterParam(event, "id") ?? "",
  );
  if (!state) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  return {
    ...state,
    meeting: { ...state.meeting, path: meetingPath(state.meeting) },
  };
});
