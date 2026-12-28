import { listMcpPlans, type McpPlanRow } from "@pma/db";

/**
 * Changes connected apps have asked for (ADR 0025): those waiting for an
 * admin, oldest first, and the latest that aren't.
 * @param event The current request.
 * @returns Both lists.
 */
export default defineEventHandler(
  async (event): Promise<{ waiting: McpPlanRow[]; past: McpPlanRow[] }> => {
    if (!event.context.admin) await requireAdmin(event);
    setResponseHeader(event, "cache-control", "no-store");
    const db = useDb(event);
    const now = new Date();
    const [waiting, past] = await Promise.all([
      listMcpPlans(db, true, now),
      listMcpPlans(db, false, now),
    ]);
    return { waiting, past };
  },
);
