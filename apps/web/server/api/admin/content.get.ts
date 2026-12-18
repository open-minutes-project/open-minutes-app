import { getContentCounts, type ContentCounts } from "@pma/db";

/**
 * How many places, bodies, meetings, people and press items the site holds,
 * for the admin Content panel.
 * @param event The current request.
 * @returns The counts.
 */
export default defineEventHandler(async (event): Promise<ContentCounts> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  setResponseHeader(event, "cache-control", "no-store");
  return await getContentCounts(useDb(event));
});
