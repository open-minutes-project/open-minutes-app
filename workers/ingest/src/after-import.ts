/** What follows a routine import: the source's alert, and subscriber notices. */
import { trackJobStep, type Db } from "@pma/db";

import { alertAfterRun, mailerFor } from "./alerts.ts";
import { sendNotices } from "./notices.ts";
import type { ImportSummary } from "./run-record.ts";
import { stopRefusedSource } from "./vendor-refusal.ts";

/** The bindings alerts and notices send email with. */
export interface AfterImportEnv {
  EMAIL?: SendEmail;
  SITE_URL: string;
  ALERTS_FROM: string;
  NOTICES_FROM: string;
}

/**
 * The current time, for steps that record when they start and finish.
 * @returns Now.
 */
const now = (): Date => new Date();

/**
 * Opens, retries or resolves the source's failure alert, then emails
 * subscribers about new records. Each is recorded as a run under the
 * import's run, when it has one. A notice failure is logged, never thrown.
 * @param env The bindings.
 * @param db The database.
 * @param runId The import run that just finished.
 * @param jobRunId The import's job run, if any.
 */
export async function afterImport(
  env: AfterImportEnv,
  db: Db,
  runId: string,
  jobRunId?: string,
): Promise<void> {
  const finishedAt = now().toISOString();
  await trackJobStep(
    db,
    jobRunId
      ? { kind: "alerts", parentId: jobRunId, summary: { runId } }
      : null,
    now,
    async () =>
      await alertAfterRun(
        db,
        mailerFor(env, env.ALERTS_FROM),
        runId,
        finishedAt,
      ),
    () => ({ status: "succeeded", summary: { runId }, error: null }),
  );
  const notices = mailerFor(env, env.NOTICES_FROM);
  if (!notices) return;
  try {
    await trackJobStep(
      db,
      jobRunId ? { kind: "notices", parentId: jobRunId } : null,
      now,
      async () => await sendNotices(db, notices, finishedAt),
      (sent) => ({ status: "succeeded", summary: { sent }, error: null }),
    );
  } catch (error) {
    console.error("Sending notices failed", error);
  }
}

/**
 * Turns the source off if its vendor refused the run through the tunnel.
 * @param env The bindings.
 * @param db The database.
 * @param sourceId The source.
 * @param errors The run's errors.
 */
export async function stopIfRefused(
  env: AfterImportEnv,
  db: Db,
  sourceId: string,
  errors: ImportSummary["errors"],
): Promise<void> {
  await stopRefusedSource(
    db,
    mailerFor(env, env.ALERTS_FROM),
    sourceId,
    errors,
    now().toISOString(),
  );
}
