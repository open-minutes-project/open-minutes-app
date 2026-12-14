import type { IngestMessage } from "../../../env";

/** Scheduled jobs an admin can run now, and the queue messages that run them. */
const JOBS = {
  /** Link checks, archive.org lookups and saves (hourly at :30). */
  links: [{ kind: "hourly" }],
  /** Caption lookup and Whisper scheduling (after each round of imports). */
  transcripts: [{ kind: "captions" }],
} as const;

/**
 * Queues one of the ingest Worker's scheduled jobs to run now, or an import
 * of every enabled source (`imports`). Its outcome shows in the Worker's logs
 * and, for imports, in each source's runs.
 * @param event The current request; `job` is `links`, `transcripts` or
 *   `imports`.
 * @returns What was queued.
 */
export default defineEventHandler(
  async (event): Promise<{ job: string; queued: number }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const job = getRouterParam(event, "job") ?? "";
    const queue = event.context.cloudflare?.env.IMPORT_QUEUE;
    if (!queue) {
      throw createError({
        statusCode: 500,
        statusMessage: "Queue binding `IMPORT_QUEUE` is missing",
      });
    }
    let messages: IngestMessage[];
    if (job === "imports") {
      const sources = await useDb(event)
        .selectFrom("source")
        .select("id")
        .where("enabled", "=", 1)
        .execute();
      messages = sources.map((s) => ({ sourceId: s.id, trigger: "manual" }));
    } else if (job === "links" || job === "transcripts") {
      messages = [...JOBS[job]];
    } else {
      throw createError({ statusCode: 404, statusMessage: "No such job" });
    }
    if (messages.length > 0) {
      await queue.sendBatch(messages.map((body) => ({ body })));
    }
    setResponseStatus(event, 202);
    return { job, queued: messages.length };
  },
);
