import { listActivity } from "@pma/db";

import {
  activityFilter,
  withTargetPath,
  type AdminActivityRun,
} from "../../../utils/admin-activity";

/**
 * One page of background work, newest first, filtered by kind, status,
 * trigger, target and time.
 * @param event The current request; see activityFilter for the query.
 * @returns The page of runs and the total that match.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{
    total: number;
    page: number;
    pageSize: number;
    rows: AdminActivityRun[];
  }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    setResponseHeader(event, "cache-control", "no-store");
    const now = new Date();
    const page = await listActivity(
      useDb(event),
      activityFilter(getQuery(event), now),
      now,
    );
    return { ...page, rows: page.rows.map(withTargetPath) };
  },
);
