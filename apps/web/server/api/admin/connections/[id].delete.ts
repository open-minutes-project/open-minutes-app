import { buildDisconnectMcp } from "@pma/db";

/**
 * Disconnects one of this admin's apps from the MCP server at once.
 * @param event The current request; `id` is the connection.
 * @returns Confirmation; 404 if it isn't theirs.
 */
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  const statements = await buildDisconnectMcp(
    useDb(event),
    getRouterParam(event, "id") ?? "",
    actorOf(admin),
    new Date().toISOString(),
  );
  if (!statements) {
    throw createError({ statusCode: 404, statusMessage: "No such connection" });
  }
  await runBatch(event, statements);
  return { ok: true };
});
