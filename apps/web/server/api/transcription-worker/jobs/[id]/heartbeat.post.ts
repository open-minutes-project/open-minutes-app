import { extendWorkerLease } from "@pma/db";

/**
 * Extends the worker's lease on a job it's still working on. A worker sends
 * one after each chunk of audio.
 * @param event The current request, with the worker's bearer token.
 * @returns The new lease end; 409 if the worker no longer holds the job.
 */
export default defineEventHandler(
  async (event): Promise<{ leaseUntil: string }> => {
    const worker = await requireWorker(event);
    const id = getRouterParam(event, "id") ?? "";
    const leaseUntil = await extendWorkerLease(
      useDb(event),
      id,
      worker.id,
      new Date(),
    );
    if (!leaseUntil) {
      throw createError({
        statusCode: 409,
        statusMessage: "This worker no longer holds the job",
      });
    }
    return { leaseUntil };
  },
);
