import { OpenBackfillError, startBackfill } from "@pma/db";

/**
 * Starts a backfill of a source's history between two dates, newest first,
 * and queues its first chunk.
 * @param event The current request; `id` is a source TypeID, the body
 *   `{ from, to }`.
 * @returns The backfill and its first chunk's job run.
 */
export default defineEventHandler(
  async (event): Promise<{ backfillId: string; jobRunId: string | null }> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    const db = useDb(event);
    const id = getRouterParam(event, "id") ?? "";
    await requireEnabledSource(event, id);
    const now = new Date();
    const range = checkBackfillRange(
      await readBody(event),
      now.toISOString().slice(0, 10),
    );
    if (!range.ok) {
      throw createError({
        statusCode: 422,
        statusMessage: "The dates have problems",
        data: { issues: range.issues },
      });
    }
    const { d1 } = jobQueueBindings(event);
    let backfillId: string;
    try {
      backfillId = await startBackfill(d1, db, {
        sourceId: id,
        range: { from: range.from, to: range.to },
        actor: actorOf(admin),
        now: now.toISOString(),
      });
    } catch (error) {
      if (error instanceof OpenBackfillError) {
        throw createError({
          statusCode: 409,
          statusMessage: "This source already has a backfill under way",
        });
      }
      throw error;
    }
    const jobRunId = await queueAdminBackfillChunk(event, db, backfillId);
    setResponseStatus(event, 201);
    return { backfillId, jobRunId };
  },
);
