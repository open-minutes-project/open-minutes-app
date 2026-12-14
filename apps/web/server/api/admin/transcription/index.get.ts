import {
  getTranscriptionEngine,
  getTranscriptionOverview,
  listTranscriptionWorkers,
  type TranscriptionEngine,
  type TranscriptionJobRow,
  type TranscriptionWorker,
} from "@pma/db";

/** What the admin transcription page shows. */
interface TranscriptionPage {
  engine: TranscriptionEngine;
  workers: TranscriptionWorker[];
  counts: Awaited<ReturnType<typeof getTranscriptionOverview>>["counts"];
  recent: TranscriptionJobRow[];
}

/**
 * The engine new jobs go to, the transcription workers, and the queue.
 * @param event The current request.
 * @returns The page's data.
 */
export default defineEventHandler(async (event): Promise<TranscriptionPage> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const db = useDb(event);
  const [engine, workers, overview] = await Promise.all([
    getTranscriptionEngine(db),
    listTranscriptionWorkers(db),
    getTranscriptionOverview(db),
  ]);
  return { engine, workers, ...overview };
});
