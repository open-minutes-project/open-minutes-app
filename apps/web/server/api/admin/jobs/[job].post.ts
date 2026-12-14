import {
  jobDedupKeyForImport,
  LINK_CHECK_DEDUP_KEY,
  TRANSCRIPT_SCAN_DEDUP_KEY,
} from "@pma/db";
import type { H3Event } from "h3";

import {
  enqueueManualJobs,
  jobQueueBindings,
  throwJobEnqueueError,
  type ManualJobSpec,
} from "../../../utils/job-queue";

type AdminJob = "imports" | "links" | "transcripts";

/**
 * Whether a route parameter names an admin job.
 * @param job The route parameter.
 * @returns True for a supported job.
 */
function isAdminJob(job: string): job is AdminJob {
  return job === "imports" || job === "links" || job === "transcripts";
}

/**
 * Builds the jobs an admin action should queue.
 * @param event The current request.
 * @param job The selected action.
 * @returns The jobs to create.
 */
async function jobsForAction(
  event: H3Event,
  job: AdminJob,
): Promise<ManualJobSpec[]> {
  if (job === "links") {
    return [
      {
        kind: "link_check",
        dedupKey: LINK_CHECK_DEDUP_KEY,
        message: (jobRunId) => ({ kind: "hourly", jobRunId }),
      },
    ];
  }
  if (job === "transcripts") {
    return [
      {
        kind: "transcript_scan",
        dedupKey: TRANSCRIPT_SCAN_DEDUP_KEY,
        message: (jobRunId) => ({ kind: "captions", jobRunId }),
      },
    ];
  }
  const sources = await useDb(event)
    .selectFrom("source")
    .select("id")
    .where("enabled", "=", 1)
    .execute();
  return sources.map((source) => ({
    kind: "import",
    targetId: source.id,
    dedupKey: jobDedupKeyForImport(source.id),
    message: (jobRunId) => ({
      sourceId: source.id,
      trigger: "manual",
      jobRunId,
    }),
  }));
}

/**
 * Queues a scheduled job to run now, or an import of every enabled source.
 * @param event The current request; job is links, transcripts or imports.
 * @returns What was queued and the created run IDs.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{
    job: string;
    queued: number;
    runIds: string[];
    skipped: number;
  }> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    const job = getRouterParam(event, "job") ?? "";
    if (!isAdminJob(job)) {
      throw createError({ statusCode: 404, statusMessage: "No such job" });
    }
    const { d1, queue } = jobQueueBindings(event);
    try {
      const result = await enqueueManualJobs({
        d1,
        db: useDb(event),
        queue,
        admin: actorOf(admin),
        jobs: await jobsForAction(event, job),
      });
      if (result.runIds.length === 0 && result.duplicateKeys.length > 0) {
        throw createError({
          statusCode: 409,
          statusMessage: "That job is already queued or running",
        });
      }
      setResponseStatus(event, 202);
      return {
        job,
        queued: result.runIds.length,
        runIds: result.runIds,
        skipped: result.duplicateKeys.length,
      };
    } catch (error) {
      throwJobEnqueueError(error, "Couldn't queue the job");
    }
  },
);
