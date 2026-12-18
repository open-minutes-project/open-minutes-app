import {
  loadActivityDetail,
  retrySpecFor,
  type AdminActivityDetail,
} from "../../../../utils/admin-activity";
import {
  enqueueManualJobs,
  jobQueueBindings,
  throwJobEnqueueError,
} from "../../../../utils/job-queue";

/**
 * Retries a failed or partly failed run: queues the same work for the same
 * target as a new manual run, linked to this one in both histories.
 * @param event The current request; `id` is a job run TypeID.
 * @returns The new run's ID and the retried run's updated detail.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{ retryRunId: string; detail: AdminActivityDetail }> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    const id = getRouterParam(event, "id") ?? "";
    const db = useDb(event);
    const detail = await loadActivityDetail(event, id);
    if (detail.actions.retry) {
      throw createError({
        statusCode: 409,
        statusMessage: detail.actions.retry,
      });
    }
    const spec = await retrySpecFor(db, detail.run);
    const { d1, queue } = jobQueueBindings(event);
    let retryRunId: string | undefined;
    try {
      const result = await enqueueManualJobs({
        d1,
        db,
        queue,
        admin: actorOf(admin),
        jobs: [spec],
      });
      retryRunId = result.runIds[0];
    } catch (error) {
      throwJobEnqueueError(error, "Couldn't queue the retry");
    }
    if (!retryRunId) {
      throw createError({
        statusCode: 409,
        statusMessage:
          "The same work is already queued or running. Open Activity to see it.",
      });
    }
    setResponseStatus(event, 202);
    setResponseHeader(event, "cache-control", "no-store");
    return { retryRunId, detail: await loadActivityDetail(event, id) };
  },
);
