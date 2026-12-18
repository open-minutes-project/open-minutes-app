import { markJobRunFailed } from "@pma/db";

import {
  loadActivityDetail,
  type AdminActivityDetail,
} from "../../../../utils/admin-activity";
import { jobQueueBindings } from "../../../../utils/job-queue";

/**
 * Marks a stuck run failed: one still queued or running that has stopped
 * reporting progress, so its key is free for a new run. Audited.
 * @param event The current request; `id` is a job run TypeID.
 * @returns The run's updated detail.
 */
export default defineEventHandler(
  async (event): Promise<AdminActivityDetail> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    const id = getRouterParam(event, "id") ?? "";
    const detail = await loadActivityDetail(event, id);
    if (detail.actions.markFailed) {
      throw createError({
        statusCode: 409,
        statusMessage: detail.actions.markFailed,
      });
    }
    const { d1 } = jobQueueBindings(event);
    const marked = await markJobRunFailed(d1, useDb(event), {
      id,
      actor: actorOf(admin),
      at: new Date().toISOString(),
    });
    if (!marked) {
      throw createError({
        statusCode: 409,
        statusMessage:
          "This run reported progress or finished before it could be marked failed.",
      });
    }
    setResponseHeader(event, "cache-control", "no-store");
    return loadActivityDetail(event, id);
  },
);
