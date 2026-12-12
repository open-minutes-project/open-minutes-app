import { getDocumentStorage, type DocumentStorage } from "@pma/db";

const DAY_MS = 86_400_000;

/**
 * How much the document cache holds, and what the last 30 days of imports
 * added, to check against the R2 budget
 * (docs/research/recordings-and-costs.md).
 * @param event The current request.
 * @returns The totals.
 */
export default defineEventHandler(async (event): Promise<DocumentStorage> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const since = new Date(Date.now() - 30 * DAY_MS).toISOString();
  return await getDocumentStorage(useDb(event), since);
});
