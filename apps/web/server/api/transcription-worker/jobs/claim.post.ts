import { claimWorkerJob } from "@pma/db";

/**
 * Hands the preferred waiting job to a transcription worker that advertises
 * the audio sources it can fetch. Old workers omit capabilities and remain
 * Archive-only.
 * @param event The current request, with the worker's bearer token.
 * @returns The job, or 204 when nothing is waiting.
 */
export default defineEventHandler(
  async (event): Promise<ClaimedJobResponse | null> => {
    const worker = await requireWorker(event);
    const body: unknown = await readBody(event);
    const capabilities = readClaimCapabilities(body);
    if (!capabilities.ok) {
      throw createError({
        statusCode: 400,
        statusMessage: "The worker capabilities are invalid",
        data: { issues: capabilities.issues },
      });
    }
    const job = await claimWorkerJob(
      useDb(event),
      worker.id,
      new Date(),
      capabilities.audioSources,
    );
    if (!job) {
      setResponseStatus(event, 204);
      return null;
    }
    return workerClaimResponse(job);
  },
);
