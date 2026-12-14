import { archiveDownloadUrl, claimWorkerJob } from "@pma/db";

/** What a worker gets for a claimed job. */
interface ClaimedJobResponse {
  id: string;
  audioUrl: string;
  audioSeconds: number;
  language: string;
  leaseUntil: string;
}

/**
 * Hands the oldest waiting job to the transcription worker that asks. The
 * worker downloads the audio itself, from the Internet Archive.
 * @param event The current request, with the worker's bearer token.
 * @returns The job, or 204 when nothing is waiting.
 */
export default defineEventHandler(
  async (event): Promise<ClaimedJobResponse | null> => {
    const worker = await requireWorker(event);
    const job = await claimWorkerJob(useDb(event), worker.id, new Date());
    if (!job) {
      setResponseStatus(event, 204);
      return null;
    }
    return {
      id: job.youtubeId,
      audioUrl: archiveDownloadUrl(job.archiveItem, job.audioFile),
      audioSeconds: job.audioSeconds,
      language: "en",
      leaseUntil: job.leaseUntil,
    };
  },
);
