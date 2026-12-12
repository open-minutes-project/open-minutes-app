import { parseTypeId } from "@pma/db";

/**
 * Starts a manual import of one source. The ingest Worker runs it from the
 * queue; its outcome appears in the source's runs.
 * @param event The current request.
 * @returns The queued source.
 */
export default defineEventHandler(
  async (event): Promise<{ sourceId: string; queued: true }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const id = getRouterParam(event, "id") ?? "";
    const source = parseTypeId(id, "source")
      ? await useDb(event)
          .selectFrom("source")
          .select("id")
          .where("id", "=", id)
          .executeTakeFirst()
      : undefined;
    if (!source) {
      throw createError({ statusCode: 404, statusMessage: "No such source" });
    }
    const queue = event.context.cloudflare?.env.IMPORT_QUEUE;
    if (!queue) {
      throw createError({
        statusCode: 500,
        statusMessage: "Queue binding `IMPORT_QUEUE` is missing",
      });
    }
    await queue.send({ sourceId: source.id, trigger: "manual" });
    setResponseStatus(event, 202);
    return { sourceId: source.id, queued: true };
  },
);
