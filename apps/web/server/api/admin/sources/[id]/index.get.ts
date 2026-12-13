import { getSourceDetail, type SourceDetail } from "@pma/db";

/**
 * One source with its settings, body mappings and latest runs.
 * @param event The current request; `id` is a source TypeID.
 * @returns The source.
 */
export default defineEventHandler(async (event): Promise<SourceDetail> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const source = await getSourceDetail(
    useDb(event),
    getRouterParam(event, "id") ?? "",
  );
  if (!source) {
    throw createError({ statusCode: 404, statusMessage: "No such source" });
  }
  return source;
});
