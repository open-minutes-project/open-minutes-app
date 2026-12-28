import {
  hasTranscriptionWorker,
  parseTypeId,
  redoWithSpeakerLabels,
  type RedoResult,
  type RedoScope,
} from "@pma/db";

/**
 * Reads which transcripts to redo from the request body.
 * @param body The body: `{ meetingId }` or `{ bodyId }`, not both;
 *   `again` goes only with a meeting.
 * @returns The scope, or undefined when it's malformed.
 */
function readScope(body: unknown): RedoScope | undefined {
  if (!body || typeof body !== "object") return undefined;
  const { meetingId, bodyId, again } = body as Record<string, unknown>;
  if (again !== undefined && typeof again !== "boolean") return undefined;
  if (typeof meetingId === "string" && bodyId === undefined) {
    return parseTypeId(meetingId, "meeting")
      ? { meetingId, again: again === true }
      : undefined;
  }
  if (typeof bodyId === "string" && meetingId === undefined && !again) {
    return parseTypeId(bodyId, "body") ? { bodyId } : undefined;
  }
  return undefined;
}

/**
 * Queues one meeting's or one public body's machine transcripts that have no
 * speaker labels, for a transcription worker to make again with them. With
 * `again`, one meeting's labeled transcripts are made again too. Each
 * new transcript replaces the old text.
 * @param event The current request; the body is `{ meetingId, again }`
 *   or `{ bodyId }`.
 * @returns How many recordings were queued and how many are left; 409 when
 *   there's nothing to redo or no worker to do it.
 */
export default defineEventHandler(async (event): Promise<RedoResult> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  const admin = event.context.admin ?? (await requireAdmin(event));
  const scope = readScope(await readBody(event));
  if (!scope) {
    throw createError({
      statusCode: 422,
      statusMessage: "Choose one meeting or one public body",
    });
  }
  const db = useDb(event);
  if (!(await hasTranscriptionWorker(db))) {
    throw createError({
      statusCode: 409,
      statusMessage:
        "Only a transcription worker can label speakers. Connect one first.",
    });
  }
  const d1 = event.context.cloudflare?.env.DB;
  if (!d1) {
    throw createError({
      statusCode: 500,
      statusMessage: "The database is not configured",
    });
  }
  const result = await redoWithSpeakerLabels(d1, db, scope, {
    actor: actorOf(admin),
    now: new Date(),
  });
  if (result.queued === 0) {
    throw createError({
      statusCode: 409,
      statusMessage:
        "meetingId" in scope && scope.again
          ? "This meeting has no machine transcript to redo, or it's already queued."
          : "No machine transcript here is missing speaker labels, or they're already queued.",
    });
  }
  setResponseStatus(event, 202);
  setResponseHeader(event, "cache-control", "no-store");
  return result;
});
