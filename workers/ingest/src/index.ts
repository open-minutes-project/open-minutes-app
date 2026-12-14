/**
 * Ingest Worker. A Cron Trigger queues one message per enabled source, then
 * one caption lookup (captions.ts) that also starts Whisper jobs within the
 * budget (whisper-schedule.ts, transcribe-workflow.ts); the queue consumer
 * runs each in turn (run.ts). The web app's admin API queues manual imports
 * the same way.
 */
import { createDb, purgeUnconfirmed } from "@pma/db";
import { cloudflareSender, SITE_NAME } from "@pma/email";

import { alertAfterRun, type Mailer } from "./alerts.ts";
import { deps, type SandboxExports } from "./deps.ts";
import { runHourly, type HourlySummary } from "./hourly.ts";
import { sendNotices } from "./notices.ts";
import { politeFetch } from "./polite.ts";
import {
  runTranscriptWork,
  type TranscriptsSummary,
} from "./transcripts-run.ts";
import type { TranscribeParams } from "./whisper.ts";

export * from "./worker-entrypoints.ts";
import {
  replayImport,
  runImport,
  type ImportDeps,
  type ImportSummary,
} from "./run.ts";

export interface Env {
  DB: D1Database;
  /** Raw payloads. */
  RAW: R2Bucket;
  IMPORT_QUEUE: Queue<ImportMessage>;
  /**
   * Optional secret: archive.org keys (`access:secret`, from
   * https://archive.org/account/s3.php) for more Wayback Machine saves a day.
   */
  ARCHIVE_ORG_KEYS?: string;
  /** Cloudflare Email Service, for failure alerts and subscriber notices. */
  EMAIL?: SendEmail;
  /** The site's origin, for links in emails. */
  SITE_URL: string;
  /** The address alerts come from, on the onboarded sending domain. */
  ALERTS_FROM: string;
  /** Workers AI, for Whisper. */
  AI: Ai;
  /** The transcription Workflow (Whisper or Cohere's API). */
  TRANSCRIBE: Workflow<TranscribeParams>;
  /** Whisper audio minutes per UTC day; a number, as text. */
  TRANSCRIBE_DAY_MINUTES: string;
  /** Whisper audio minutes per month: the spending cap. */
  TRANSCRIBE_MONTH_MINUTES: string;
  /** Cohere API key (a secret), for the `cohere-api` engine; optional. */
  COHERE_API_KEY?: string;
  /** The address subscriber notices come from. */
  NOTICES_FROM: string;
  /** Loads plugin sandboxes (Dynamic Workers). */
  LOADER?: WorkerLoader;
  /** "off" runs plugins in this Worker instead of in sandboxes. */
  PLUGIN_SANDBOX?: string;
}

/** A queued import. */
export type ImportMessage =
  | { sourceId: string; trigger: "schedule" | "manual" }
  | { replayRunId: string }
  | { kind: "captions" }
  // The hourly link checks and archive.org lookups, run now from /admin.
  | { kind: "hourly" };

/** The cron in `wrangler.jsonc` that runs link-health checks. */
const LINK_CHECK_CRON = "30 * * * *";

/**
 * Builds a mailer from the Worker's bindings.
 * @param env The bindings.
 * @param from The address to send from.
 * @returns The mailer, or undefined without an email binding.
 */
function mailer(env: Env, from: string): Mailer | undefined {
  if (!env.EMAIL) return undefined;
  return {
    sender: cloudflareSender(env.EMAIL),
    from: { email: from, name: SITE_NAME },
    siteUrl: env.SITE_URL,
  };
}

/**
 * Checks a queue message's shape.
 * @param body The message body.
 * @returns Whether it's an import message.
 */
function isImportMessage(body: unknown): body is ImportMessage {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  if (typeof b.replayRunId === "string") return true;
  if (b.kind === "captions" || b.kind === "hourly") return true;
  return (
    typeof b.sourceId === "string" &&
    (b.trigger === "schedule" || b.trigger === "manual")
  );
}

/**
 * Runs what one queue message asks for.
 * @param importDeps What the pipeline runs against.
 * @param body The message.
 * @returns The run's outcome.
 */
async function runMessage(
  importDeps: ImportDeps,
  body: Exclude<ImportMessage, { kind: string }>,
): Promise<ImportSummary> {
  if ("replayRunId" in body) {
    return await replayImport(importDeps, body.replayRunId);
  }
  return await runImport(importDeps, body);
}

/**
 * Runs the NCSD backfill and the caption lookup, then starts Whisper jobs
 * for recordings without any.
 * @param env The bindings.
 * @returns What both did.
 */
async function runTranscripts(env: Env): Promise<TranscriptsSummary> {
  return await runTranscriptWork({
    db: createDb(env.DB),
    raw: env.RAW,
    fetch: politeFetch,
    limits: {
      dayMinutes: Number(env.TRANSCRIBE_DAY_MINUTES),
      monthMinutes: Number(env.TRANSCRIBE_MONTH_MINUTES),
    },
    cohereReady: Boolean(env.COHERE_API_KEY),
    start: async (params) => {
      const instance = await env.TRANSCRIBE.create({
        id: `${params.youtubeId}-${Date.now()}`,
        params,
      });
      return instance.id;
    },
  });
}

/**
 * Runs the hourly link checks and archive.org lookups.
 * @param env The bindings.
 * @returns What they did.
 */
async function hourly(env: Env): Promise<HourlySummary> {
  return await runHourly({
    db: createDb(env.DB),
    fetch: politeFetch,
    archiveKeys: env.ARCHIVE_ORG_KEYS,
  });
}

/**
 * Runs one queued import, then checks the source's failure alert and tells
 * subscribers what's new (email trouble never fails the import); or runs the
 * transcript work or the hourly job.
 * @param env The bindings.
 * @param body The message.
 * @param exports The Worker's own entrypoints, for sandboxes.
 * @returns The run's outcome.
 */
async function runAndAlert(
  env: Env,
  body: ImportMessage,
  exports: SandboxExports,
): Promise<ImportSummary | TranscriptsSummary | HourlySummary> {
  const importDeps = deps(env, exports);
  if ("kind" in body) {
    return body.kind === "hourly"
      ? await hourly(env)
      : await runTranscripts(env);
  }
  const summary = await runMessage(importDeps, body);
  const now = new Date().toISOString();
  await alertAfterRun(
    importDeps.db,
    mailer(env, env.ALERTS_FROM),
    summary.runId,
    now,
  );
  const notices = mailer(env, env.NOTICES_FROM);
  if (notices) {
    try {
      await sendNotices(importDeps.db, notices, now);
    } catch (error) {
      console.error("Sending notices failed", error);
    }
  }
  return summary;
}

export default {
  fetch(): Response {
    return new Response("Not found", { status: 404 });
  },

  async scheduled(controller, env): Promise<void> {
    if (controller.cron === LINK_CHECK_CRON) {
      await hourly(env);
      return;
    }
    const db = createDb(env.DB);
    await purgeUnconfirmed(db, new Date().toISOString());
    const sources = await db
      .selectFrom("source")
      .select("id")
      .where("enabled", "=", 1)
      .execute();
    await env.IMPORT_QUEUE.sendBatch([
      ...sources.map((s) => ({
        body: { sourceId: s.id, trigger: "schedule" as const },
      })),
      // After the imports, so new recordings are looked up in the same round.
      { body: { kind: "captions" as const } },
    ]);
  },

  async queue(batch, env, ctx): Promise<void> {
    for (const message of batch.messages) {
      const body: unknown = message.body;
      if (!isImportMessage(body)) {
        console.error("Dropping a malformed import message", body);
        message.ack();
        continue;
      }
      try {
        // oxlint-disable-next-line no-await-in-loop -- imports run one at a time to stay polite to sources
        const summary = await runAndAlert(
          env,
          body,
          ctx.exports as unknown as SandboxExports,
        );
        console.log("Import finished", summary);
        message.ack();
      } catch (error) {
        // Only setup failures (the source is gone, D1 is down) land here;
        // plugin failures are recorded on the run.
        console.error("Import failed to run", error);
        message.retry();
      }
    }
  },
} satisfies ExportedHandler<Env, ImportMessage>;
