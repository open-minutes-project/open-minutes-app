import {
  parseTranscriptStartInput,
  parseTypeId,
  planTranscriptStart,
} from "@pma/db";

/**
 * Records where an agenda item's discussion starts in one of its meeting's
 * transcripts, after an admin has checked it against the recording (#134).
 * The meeting page then links the item to that paragraph. The change is
 * locked against imports and kept in the audit trail.
 * @param event The current request; `id` is an agenda item TypeID. The body
 *   is `{ artifactId, offset, evidenceUrl?, note? }`, with `offset` in
 *   milliseconds, or `{ artifactId: null }` to remove the start.
 * @returns The item's ID and what's stored now.
 */
export default defineEventHandler(async (event) => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  const id = getRouterParam(event, "id") ?? "";
  if (!parseTypeId(id, "agenda_item")) {
    throw createError({
      statusCode: 404,
      statusMessage: "No such agenda item",
    });
  }
  const body: unknown = await readBody(event);
  const start = parseTranscriptStartInput(body);
  if (start === undefined) {
    throw createError({
      statusCode: 422,
      statusMessage: "Give a transcript and a whole number of milliseconds",
    });
  }
  const { evidenceUrl, note } = (body ?? {}) as Record<string, unknown>;
  const plan = await planTranscriptStart(useDb(event), id, start, {
    actor: actorOf(admin),
    now: new Date().toISOString(),
    evidenceUrl: typeof evidenceUrl === "string" ? evidenceUrl : null,
    note: typeof note === "string" ? note : null,
  });
  if (!plan.ok) {
    throw createError({
      statusCode: plan.status,
      statusMessage: plan.message,
    });
  }
  await runBatch(event, plan.statements);
  return { id, transcriptStart: start };
});
