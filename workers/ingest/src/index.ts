/**
 * Ingest Worker. A Cron Trigger queues one message per enabled source, then
 * one caption lookup (captions.ts) that also starts Whisper jobs within the
 * budget (whisper-schedule.ts, transcribe-workflow.ts); the queue consumer
 * runs each in turn (run.ts). The web app's admin API queues manual imports
 * the same way.
 */
import { createDb } from "@pma/db";
import { cloudflareSender } from "@pma/email";
import { plugins } from "@pma/plugins";
import { createPoliteFetch } from "@pma/source-sdk";

import { alertAfterRun, type AlertMailer } from "./alerts.ts";
import { runCaptions, type CaptionSummary } from "./captions.ts";
import { runLinkChecks } from "./links.ts";
import {
  startTranscriptions,
  type ScheduleSummary,
} from "./whisper-schedule.ts";
import type { TranscribeParams } from "./whisper.ts";

export { TranscribeWorkflow } from "./transcribe-workflow.ts";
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
  /** Cached copies of artifacts' documents (#21). */
  DOCUMENTS: R2Bucket;
  IMPORT_QUEUE: Queue<ImportMessage>;
  /** Cloudflare Email Service, for failure alerts. */
  EMAIL?: SendEmail;
  /** The site's origin, for links in emails. */
  SITE_URL: string;
  /** The address alerts come from, on the onboarded sending domain. */
  ALERTS_FROM: string;
  /** Workers AI, for Whisper (#37). */
  AI: Ai;
  /** The Whisper Workflow. */
  TRANSCRIBE: Workflow<TranscribeParams>;
  /** Whisper audio minutes per UTC day; a number, as text. */
  TRANSCRIBE_DAY_MINUTES: string;
  /** Whisper audio minutes per month: the spending cap. */
  TRANSCRIBE_MONTH_MINUTES: string;
}

/** A queued import. */
export type ImportMessage =
  | { sourceId: string; trigger: "schedule" | "manual" }
  | { replayRunId: string }
  | { kind: "captions" };

/** The cron in `wrangler.jsonc` that runs link-health checks (#31). */
const LINK_CHECK_CRON = "30 * * * *";

/** One per isolate, so per-host rate limits hold across imports. */
const politeFetch = createPoliteFetch();

/**
 * Builds the pipeline's dependencies from the Worker's bindings.
 * @param env The bindings.
 * @returns The dependencies.
 */
function deps(env: Env): ImportDeps {
  return {
    db: createDb(env.DB),
    d1: env.DB,
    blobs: env.RAW,
    documents: env.DOCUMENTS,
    plugins,
    fetch: politeFetch,
  };
}

/**
 * Builds the alert mailer from the Worker's bindings.
 * @param env The bindings.
 * @returns The mailer, or undefined without an email binding.
 */
function mailer(env: Env): AlertMailer | undefined {
  if (!env.EMAIL) return undefined;
  return {
    sender: cloudflareSender(env.EMAIL),
    from: { email: env.ALERTS_FROM, name: "Open Minutes Project" },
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
  if (typeof b.replayRunId === "string" || b.kind === "captions") return true;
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
  body: Exclude<ImportMessage, { kind: "captions" }>,
): Promise<ImportSummary> {
  if ("replayRunId" in body) {
    return await replayImport(importDeps, body.replayRunId);
  }
  return await runImport(importDeps, body);
}

/**
 * Looks up captions, then starts Whisper jobs for recordings without any.
 * @param env The bindings.
 * @returns What both did.
 */
async function runTranscripts(
  env: Env,
): Promise<CaptionSummary & ScheduleSummary> {
  const db = createDb(env.DB);
  const captions = await runCaptions({
    db,
    documents: env.DOCUMENTS,
    fetch: politeFetch,
  });
  const whisper = await startTranscriptions({
    db,
    fetch: politeFetch,
    limits: {
      dayMinutes: Number(env.TRANSCRIBE_DAY_MINUTES),
      monthMinutes: Number(env.TRANSCRIBE_MONTH_MINUTES),
    },
    start: async (params) => {
      const instance = await env.TRANSCRIBE.create({
        id: `${params.youtubeId}-${Date.now()}`,
        params,
      });
      return instance.id;
    },
  });
  return { ...captions, ...whisper };
}

/**
 * Runs one queued import, then checks the source's failure alert; or runs
 * the caption lookup.
 * @param env The bindings.
 * @param body The message.
 * @returns The run's outcome.
 */
async function runAndAlert(
  env: Env,
  body: ImportMessage,
): Promise<ImportSummary | (CaptionSummary & ScheduleSummary)> {
  const importDeps = deps(env);
  if ("kind" in body) return await runTranscripts(env);
  const summary = await runMessage(importDeps, body);
  const now = new Date().toISOString();
  await alertAfterRun(importDeps.db, mailer(env), summary.runId, now);
  return summary;
}

export default {
  fetch(): Response {
    return new Response("Not found", { status: 404 });
  },

  async scheduled(controller, env): Promise<void> {
    if (controller.cron === LINK_CHECK_CRON) {
      const db = createDb(env.DB);
      const summary = await runLinkChecks({ db, fetch: politeFetch });
      console.log("Link checks finished", summary);
      return;
    }
    const sources = await createDb(env.DB)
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

  async queue(batch, env): Promise<void> {
    for (const message of batch.messages) {
      const body: unknown = message.body;
      if (!isImportMessage(body)) {
        console.error("Dropping a malformed import message", body);
        message.ack();
        continue;
      }
      try {
        // oxlint-disable-next-line no-await-in-loop -- imports run one at a time to stay polite to sources
        const summary = await runAndAlert(env, body);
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
