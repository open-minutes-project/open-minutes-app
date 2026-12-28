/** Processes queued imports and scheduled scans with durable job claims. */
import { createDb } from "@pma/db";

import { afterImport, stopIfRefused } from "./after-import.ts";
import { runBackfillChunk } from "./backfill-jobs.ts";
import { deps, type SandboxExports } from "./deps.ts";
import { executeClaimedJob } from "./job-execution.ts";
import {
  failJobRunFromError,
  finishLinkCheckJobRun,
  finishTranscriptScanJobRun,
} from "./job-runs.ts";
import { runHourlyJob, type ImportMessage } from "./job-scheduler.ts";
import { runTargetedTranscriptionJob } from "./job-transcription.ts";
import {
  runTranscriptsJob,
  type TranscriptsJobEnv,
} from "./job-transcripts.ts";
import { replayImport, runImport, type ImportSummary } from "./run.ts";

type WorkerEnv = Parameters<typeof deps>[0] &
  TranscriptsJobEnv & {
    ARCHIVE_ORG_KEYS?: string;
    EMAIL?: SendEmail;
    SITE_URL: string;
    ALERTS_FROM: string;
    NOTICES_FROM: string;
  };

/**
 * Checks a backfill chunk's own fields, when a message has them.
 * @param b The message body.
 * @returns Whether they're absent or well formed.
 */
function validBackfillFields(b: Record<string, unknown>): boolean {
  if (!("backfillId" in b)) return true;
  const range = b.range as Record<string, unknown> | undefined;
  return (
    typeof b.backfillId === "string" &&
    b.trigger === "schedule" &&
    typeof range?.from === "string" &&
    typeof range.to === "string"
  );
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
  if (
    (b.kind === "captions" || b.kind === "hourly") &&
    typeof b.jobRunId === "string"
  ) {
    return true;
  }
  if (
    b.kind === "transcription" &&
    typeof b.meetingId === "string" &&
    typeof b.jobRunId === "string"
  ) {
    return true;
  }
  return (
    typeof b.sourceId === "string" &&
    (b.trigger === "schedule" || b.trigger === "manual") &&
    typeof b.jobRunId === "string" &&
    validBackfillFields(b)
  );
}

/**
 * Runs one queued transcript scan or link check.
 * @param env The bindings.
 * @param body The scan message.
 * @returns Its summary, or null when already finished.
 */
async function runScanJob(
  env: WorkerEnv,
  body: Extract<ImportMessage, { kind: "captions" | "hourly" }>,
): Promise<
  | Awaited<ReturnType<typeof runTranscriptsJob>>
  | Awaited<ReturnType<typeof runHourlyJob>>
  | null
> {
  const db = createDb(env.DB);
  if (body.kind === "hourly") {
    return await executeClaimedJob(
      db,
      body.jobRunId,
      () => new Date(),
      async () => await runHourlyJob(env, body.jobRunId),
      async (summary, at) =>
        await finishLinkCheckJobRun(db, body.jobRunId, summary.links, at),
    );
  }
  return await executeClaimedJob(
    db,
    body.jobRunId,
    () => new Date(),
    async () => await runTranscriptsJob(env, body.jobRunId),
    async (summary, at) =>
      await finishTranscriptScanJobRun(db, body.jobRunId, summary, at),
  );
}

/**
 * Runs one targeted transcription request for a meeting.
 * @param env The bindings.
 * @param body The targeted transcription message.
 * @returns Its outcome, or null when already finished.
 */
async function runTargetedJob(
  env: WorkerEnv,
  body: Extract<ImportMessage, { kind: "transcription" }>,
): Promise<Awaited<ReturnType<typeof runTargetedTranscriptionJob>>> {
  return await runTargetedTranscriptionJob(env, body.meetingId, body.jobRunId);
}

/**
 * Runs one queued import or replay, then sends alerts and subscriber notices
 * after a source import.
 * @param env The bindings.
 * @param body The import message.
 * @param exports The Worker's own entrypoints, for sandboxes.
 * @returns Its summary, or null when already finished.
 */
async function runImportJob(
  env: WorkerEnv,
  body: Extract<ImportMessage, { sourceId: string } | { replayRunId: string }>,
  exports: SandboxExports,
): Promise<ImportSummary | null> {
  if ("replayRunId" in body) {
    return await replayImport(deps(env, exports), body.replayRunId);
  }
  // A backfill's chunks report on the backfill, not as source alerts.
  const db = createDb(env.DB);
  if ("backfillId" in body) {
    const chunk = await runBackfillChunk(env, deps(env, exports), body);
    if (chunk) await stopIfRefused(env, db, body.sourceId, chunk.errors);
    return chunk;
  }
  const summary = await executeClaimedJob(
    db,
    body.jobRunId,
    () => new Date(),
    async () => await runImport(deps(env, exports), body),
    async () => {},
  );
  if (!summary) return null;
  await stopIfRefused(env, db, body.sourceId, summary.errors);
  await afterImport(env, db, summary.runId, body.jobRunId);
  return summary;
}

/**
 * Handles one validated queue message and returns what the job did.
 * @param env The bindings.
 * @param body The message.
 * @param exports The Worker's own entrypoints, for sandboxes.
 * @returns The summary, or null when the run was already terminal.
 */
async function runAndAlert(
  env: WorkerEnv,
  body: ImportMessage,
  exports: SandboxExports,
): Promise<
  | ImportSummary
  | Awaited<ReturnType<typeof runScanJob>>
  | Awaited<ReturnType<typeof runHourlyJob>>
  | Awaited<ReturnType<typeof runTargetedTranscriptionJob>>
  | null
> {
  if (!("kind" in body)) return await runImportJob(env, body, exports);
  if (body.kind === "transcription") return await runTargetedJob(env, body);
  return await runScanJob(env, body);
}

/**
 * Processes a queue batch one message at a time. Invalid messages are dropped;
 * thrown failures are recorded on their job run and the message is retried.
 * @param batch The queue batch.
 * @param env The bindings.
 * @param rawExports The Worker's own entrypoints.
 * @returns Nothing.
 */
export async function handleQueueBatch(
  batch: MessageBatch<ImportMessage>,
  env: WorkerEnv,
  rawExports: unknown,
): Promise<void> {
  const exports = rawExports as SandboxExports;
  for (const message of batch.messages) {
    const body: unknown = message.body;
    if (!isImportMessage(body)) {
      console.error("Dropping a malformed import message", body);
      message.ack();
      continue;
    }
    try {
      // oxlint-disable-next-line no-await-in-loop -- work runs one at a time to stay polite to sources
      const summary = await runAndAlert(env, body, exports);
      if (summary) console.log("Queued job finished", summary);
      message.ack();
    } catch (error) {
      console.error("Queued job failed to run", error);
      if ("jobRunId" in body) {
        try {
          // oxlint-disable-next-line no-await-in-loop -- recording the failure before retrying
          await failJobRunFromError(
            createDb(env.DB),
            body.jobRunId,
            error,
            new Date().toISOString(),
          );
        } catch (recordError) {
          console.error("Recording job failure failed", recordError);
        }
      }
      message.retry();
    }
  }
}
