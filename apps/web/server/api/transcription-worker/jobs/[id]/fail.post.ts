import { releaseWorkerJob } from "@pma/db";
import { z } from "zod";

const failure = z.object({ error: z.string().trim().min(1).max(1000) });

/**
 * Gives a job back after the worker couldn't transcribe it: it's queued
 * again, or failed after a few tries.
 * @param event The current request, with the worker's bearer token.
 * @returns Nothing; 409 if the worker no longer holds the job.
 */
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const worker = await requireWorker(event);
  const parsed = failure.safeParse(await readBody(event));
  const error = parsed.success ? parsed.data.error : "The worker failed";
  const id = getRouterParam(event, "id") ?? "";
  const held = await releaseWorkerJob(
    useDb(event),
    id,
    worker.id,
    `${worker.name}: ${error}`,
    new Date(),
  );
  if (!held) {
    throw createError({
      statusCode: 409,
      statusMessage: "This worker no longer holds the job",
    });
  }
  return { ok: true };
});
