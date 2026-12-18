import { getSchedulePage, type SchedulePage } from "@pma/db";

/**
 * The admin Schedule page: each schedule's last and next run, the pause
 * switches and the sources turned off.
 * @param event The current request.
 * @returns The page.
 */
export default defineEventHandler(async (event): Promise<SchedulePage> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  setResponseHeader(event, "cache-control", "no-store");
  return await getSchedulePage(useDb(event), new Date());
});
