import {
  getMeetingTranscriptionState,
  jobDedupKeyForTranscription,
  type Db,
  type MeetingTranscriptionState,
} from "@pma/db";
import type { H3Event } from "h3";

import {
  enqueueManualJobs,
  jobQueueBindings,
  throwJobEnqueueError,
} from "../../../../utils/job-queue";
import { meetingPath } from "../../../../utils/paths";

/**
 * Adds the canonical meeting path to an admin transcription state.
 * @param state The loaded state.
 * @returns The state ready for the page.
 */
function withMeetingPath(state: MeetingTranscriptionState) {
  return {
    ...state,
    meeting: { ...state.meeting, path: meetingPath(state.meeting) },
  };
}

/**
 * Creates the durable run and sends its targeted queue message.
 * @param event The current request.
 * @param db The database.
 * @param admin The requesting admin.
 * @param id The meeting TypeID.
 * @returns Nothing; throws a 409 for an active duplicate or 503 on queue failure.
 */
async function enqueueTargetedRequest(
  event: H3Event,
  db: Db,
  admin: Parameters<typeof actorOf>[0],
  id: string,
): Promise<void> {
  const { d1, queue } = jobQueueBindings(event);
  try {
    const result = await enqueueManualJobs({
      d1,
      db,
      queue,
      admin: actorOf(admin),
      jobs: [
        {
          kind: "transcription",
          targetId: id,
          dedupKey: jobDedupKeyForTranscription(id),
          message: (jobRunId) => ({
            kind: "transcription",
            meetingId: id,
            jobRunId,
          }),
        },
      ],
    });
    if (result.runIds.length === 0) {
      throw createError({
        statusCode: 409,
        statusMessage:
          "A transcription is already queued or running for this meeting.",
      });
    }
  } catch (error) {
    throwJobEnqueueError(error, "Couldn't request transcription");
  }
}

/**
 * Requests a targeted transcription for one eligible meeting.
 * @param event The current request; `id` is a meeting TypeID.
 * @returns The updated state, or 409 when the meeting can't be requested.
 */
export default defineEventHandler(async (event) => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  const db = useDb(event);
  const id = getRouterParam(event, "id") ?? "";
  const state = await getMeetingTranscriptionState(db, id);
  if (!state) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  if (!state.eligible) {
    throw createError({
      statusCode: 409,
      statusMessage:
        state.unavailableReason ?? "This meeting can't be transcribed.",
    });
  }
  await enqueueTargetedRequest(event, db, admin, id);
  const updated = await getMeetingTranscriptionState(db, id);
  if (!updated) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  setResponseStatus(event, 202);
  setResponseHeader(event, "cache-control", "no-store");
  return withMeetingPath(updated);
});
