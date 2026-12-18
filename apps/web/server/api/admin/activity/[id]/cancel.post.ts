import { cancelJobRun } from "@pma/db";

import {
  loadActivityDetail,
  type AdminActivityDetail,
} from "../../../../utils/admin-activity";
import { jobQueueBindings } from "../../../../utils/job-queue";

/**
 * Cancels a queued run before it starts. Its queue message stays in the
 * queue, but the ingest Worker skips a run that is no longer queued.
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
    const cancelled = await cancelJobRun(d1, useDb(event), {
      id,
      actor: actorOf(admin),
      at: new Date().toISOString(),
    });
    if (!cancelled) {
      throw createError({
        statusCode: 409,
        statusMessage:
          "This run started before it could be cancelled. Work that has started can't be cancelled yet.",
      });
    }
    setResponseHeader(event, "cache-control", "no-store");
    return loadActivityDetail(event, id);
  },
);
