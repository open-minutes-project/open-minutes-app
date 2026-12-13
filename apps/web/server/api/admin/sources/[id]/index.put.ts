import { parseTypeId } from "@pma/db";

/**
 * Replaces a source's settings and body mappings. Its settings must pass the
 * plugin's `configSchema`.
 * @param event The current request; `id` is a source TypeID.
 * @returns The source's ID.
 */
export default defineEventHandler(async (event): Promise<{ id: string }> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const id = getRouterParam(event, "id") ?? "";
  const exists =
    parseTypeId(id, "source") &&
    (await useDb(event)
      .selectFrom("source")
      .select("id")
      .where("id", "=", id)
      .executeTakeFirst());
  if (!exists) {
    throw createError({ statusCode: 404, statusMessage: "No such source" });
  }
  const input = await readSourceInput(event);
  return { id: await saveSource(event, input, id) };
});
