import {
  hasTranscriptionWorker,
  listUnlabeledBodies,
  type UnlabeledBody,
} from "@pma/db";

/** What the admin page's speaker label section shows. */
interface UnlabeledTranscripts {
  /** Whether a worker is connected to redo them. */
  workerReady: boolean;
  bodies: UnlabeledBody[];
}

/**
 * The public bodies whose machine transcripts have no speaker labels.
 * @param event The current request.
 * @returns The bodies, and whether they can be redone.
 */
export default defineEventHandler(
  async (event): Promise<UnlabeledTranscripts> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    setResponseHeader(event, "cache-control", "no-store");
    const db = useDb(event);
    const [workerReady, bodies] = await Promise.all([
      hasTranscriptionWorker(db),
      listUnlabeledBodies(db),
    ]);
    return { workerReady, bodies };
  },
);
