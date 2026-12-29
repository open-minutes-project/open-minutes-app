import {
  listSecurityEvents,
  listTranscriptionWorkers,
  type SecurityEvent,
  type TranscriptionWorker,
} from "@pma/db";

/**
 * The admin's recent security events, and the transcription workers whose
 * own tokens a reset doesn't end.
 * @param event The current request.
 * @returns The events, newest first, and the workers not yet revoked.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{ events: SecurityEvent[]; workers: TranscriptionWorker[] }> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    setResponseHeader(event, "cache-control", "no-store");
    const db = useDb(event);
    const [events, workers] = await Promise.all([
      listSecurityEvents(db, admin.id),
      listTranscriptionWorkers(db),
    ]);
    return { events, workers: workers.filter((w) => !w.revokedAt) };
  },
);
