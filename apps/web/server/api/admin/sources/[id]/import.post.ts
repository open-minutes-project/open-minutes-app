import { jobDedupKeyForImport } from "@pma/db";

import {
  enqueueManualJobs,
  jobQueueBindings,
  throwJobEnqueueError,
} from "../../../../utils/job-queue";

/**
 * Starts a manual import of one source. The run is stored before its queue
 * message, and a failed send is recorded on the run.
 * @param event The current request.
 * @returns The queued source and its job run.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{ sourceId: string; queued: true; jobRunId: string }> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    const sourceId = await requireEnabledSource(
      event,
      getRouterParam(event, "id") ?? "",
    );
    const { d1, queue } = jobQueueBindings(event);
    try {
      const result = await enqueueManualJobs({
        d1,
        db: useDb(event),
        queue,
        admin: actorOf(admin),
        jobs: [
          {
            kind: "import",
            targetId: sourceId,
            dedupKey: jobDedupKeyForImport(sourceId),
            message: (jobRunId) => ({
              sourceId,
              trigger: "manual",
              jobRunId,
            }),
          },
        ],
      });
      if (result.runIds.length === 0) {
        throw createError({
          statusCode: 409,
          statusMessage:
            "An import for this source is already queued or running",
        });
      }
      setResponseStatus(event, 202);
      return { sourceId, queued: true, jobRunId: result.runIds[0]! };
    } catch (error) {
      throwJobEnqueueError(error, "Couldn't queue the import");
    }
  },
);
