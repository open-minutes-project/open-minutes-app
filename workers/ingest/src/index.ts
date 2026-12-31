import { createDb, LINK_CHECK_CRON, purgeSignInLeftovers } from "@pma/db";
/**
 * Ingest Worker. A Cron Trigger queues one message per enabled source, then
 * one caption lookup (captions.ts) that also starts Whisper jobs within the
 * budget (whisper-schedule.ts, transcribe-workflow.ts); the queue consumer
 * runs each in turn (run.ts). The web app's admin API queues manual imports
 * the same way. Every queued message carries its durable job_run ID.
 */
import { env as bindings } from "cloudflare:workers";

import { deleteRestoredAccounts } from "./account-deletions.ts";
import { queueDueRechecks, queueIdleBackfills } from "./backfill-jobs.ts";
import {
  runScheduledJobs,
  runScheduledLinkCheck,
  type ImportMessage,
  type SchedulerEnv,
} from "./job-scheduler.ts";
import { queueNotifications } from "./push-schedule.ts";
import { handlePushBatch, PUSH_QUEUE, type PushMessage } from "./push-send.ts";
import { handleQueueBatch } from "./queue-worker.ts";
import { setVendorTunnel } from "./vendor-tunnel.ts";
import type { TranscribeParams } from "./whisper.ts";

export * from "./worker-entrypoints.ts";
export type { ImportMessage } from "./job-scheduler.ts";

export interface Env extends SchedulerEnv {
  DB: D1Database;
  /** Raw payloads. */
  RAW: R2Bucket;
  IMPORT_QUEUE: Queue<ImportMessage>;
  /** Browser notifications, sent apart from imports so neither waits. */
  PUSH_QUEUE: Queue<PushMessage>;
  /**
   * Signs browser notifications (a secret): a private JWK, made by
   * scripts/deploy.ts. Without it, none are sent.
   */
  PUSH_SIGNING_KEY?: string;
  /**
   * Optional secret: archive.org keys (access:secret, from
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
  /**
   * The vendor tunnel (ADR 0023). scripts/deploy.ts adds it when the
   * VENDOR_TUNNEL_ID variable is set; without it, every request is direct.
   */
  VENDOR_TUNNEL?: Fetcher;
}

// At startup, so every entrypoint in the isolate has it, PoliteGateway included.
setVendorTunnel((bindings as unknown as Env).VENDOR_TUNNEL);

export default {
  fetch(): Response {
    return new Response("Not found", { status: 404 });
  },

  async scheduled(controller, env): Promise<void> {
    // Hourly and with the imports: starts new backfills and restarts any
    // whose next chunk was never queued.
    try {
      await queueIdleBackfills(env);
    } catch (error) {
      console.error("Queueing backfills failed", error);
    }
    // Also hourly, so nothing from signing in outlives its day (ADR 0026).
    try {
      await purgeSignInLeftovers(createDb(env.DB), new Date());
    } catch (error) {
      console.error("Deleting old sign-in data failed", error);
    }
    try {
      await deleteRestoredAccounts(env.DB, new Date());
    } catch (error) {
      console.error("Deleting restored accounts failed", error);
    }
    if (controller.cron === LINK_CHECK_CRON) {
      try {
        const queued = await queueNotifications(env, new Date());
        if (queued > 0) console.log("Queued notifications", { queued });
      } catch (error) {
        console.error("Queueing notifications failed", error);
      }
      await runScheduledLinkCheck(env);
      return;
    }
    await runScheduledJobs(env);
    await queueDueRechecks(env);
  },

  async queue(batch, env, ctx): Promise<void> {
    if (batch.queue === PUSH_QUEUE) {
      await handlePushBatch(batch as MessageBatch<PushMessage>, env);
      return;
    }
    await handleQueueBatch(
      batch as MessageBatch<ImportMessage>,
      env,
      ctx.exports,
    );
  },
} satisfies ExportedHandler<Env, ImportMessage | PushMessage>;
