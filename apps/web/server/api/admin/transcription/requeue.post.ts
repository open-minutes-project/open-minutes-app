import { getTranscriptionEngine, requeueForEngine } from "@pma/db";

/**
 * Queues every machine transcription another engine made, or is waiting
 * for, for the chosen engine to make again. New transcripts are added as new
 * versions, so the old ones are kept.
 * @param event The current request.
 * @returns How many were queued.
 */
export default defineEventHandler(
  async (event): Promise<{ queued: number }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const db = useDb(event);
    const engine = await getTranscriptionEngine(db);
    return { queued: await requeueForEngine(db, engine, new Date()) };
  },
);
