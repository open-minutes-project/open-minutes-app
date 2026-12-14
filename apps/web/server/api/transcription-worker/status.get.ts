/**
 * Confirms a stored transcription-worker credential is still valid without
 * taking a job, and records that the worker was seen.
 * @param event The current request, with the worker's bearer token.
 * @returns The authenticated worker.
 */
export default defineEventHandler(
  async (event): Promise<{ id: string; name: string }> =>
    await requireWorker(event),
);
