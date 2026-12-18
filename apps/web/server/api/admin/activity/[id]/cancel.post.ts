import { cancelJobRun, requestJobRunCancel } from "@pma/db";

import {
  loadActivityDetail,
  type AdminActivityDetail,
} from "../../../../utils/admin-activity";
import { jobQueueBindings } from "../../../../utils/job-queue";

/**
 * Cancels a queued run before it starts. Its queue message stays in the
 * queue, but the ingest Worker skips a run that is no longer queued. A
 * running import is asked to stop instead: it stops before its next
 * meeting and ends as cancelled.
 * @param event The current request; `id` is a job run TypeID.
 * @returns The run's updated detail.
 */
export default defineEventHandler(
  async (event): Promise<AdminActivityDetail> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    const id = getRouterParam(event, "id") ?? "";
    const detail = await loadActivityDetail(event, id);
    if (detail.actions.cancel) {
      throw createError({
        statusCode: 409,
        statusMessage: detail.actions.cancel,
      });
    }
    const { d1 } = jobQueueBindings(event);
    const input = { id, actor: actorOf(admin), at: new Date().toISOString() };
    const cancelled =
      detail.run.status === "running"
        ? await requestJobRunCancel(d1, useDb(event), input)
        : await cancelJobRun(d1, useDb(event), input);
    if (!cancelled) {
      throw createError({
        statusCode: 409,
        statusMessage:
          detail.run.status === "running"
            ? "This run finished before the stop could be requested."
            : "This run started before it could be cancelled. Open it again to see whether it can be stopped.",
      });
    }
    setResponseHeader(event, "cache-control", "no-store");
    return loadActivityDetail(event, id);
  },
);
