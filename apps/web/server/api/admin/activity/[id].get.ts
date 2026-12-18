import {
  loadActivityDetail,
  type AdminActivityDetail,
} from "../../../utils/admin-activity";

/**
 * One run in full: its target, timing, error, import log, history and which
 * actions apply.
 * @param event The current request; `id` is a job run TypeID.
 * @returns The run's detail.
 */
export default defineEventHandler(
  async (event): Promise<AdminActivityDetail> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    setResponseHeader(event, "cache-control", "no-store");
    return loadActivityDetail(event, getRouterParam(event, "id") ?? "");
  },
);
