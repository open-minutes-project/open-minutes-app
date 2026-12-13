import { listSourceHealth, type SourceHealth } from "@pma/db";

/**
 * Every configured source with its health, failing sources first.
 * @param event The current request.
 * @returns The sources.
 */
export default defineEventHandler(async (event): Promise<SourceHealth[]> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  return await listSourceHealth(useDb(event));
});
