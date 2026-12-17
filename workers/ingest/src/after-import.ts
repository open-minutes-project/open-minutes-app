/** What follows a routine import: the source's alert, and subscriber notices. */
import type { Db } from "@pma/db";

import { alertAfterRun, mailerFor } from "./alerts.ts";
import { sendNotices } from "./notices.ts";

/** The bindings alerts and notices send email with. */
export interface AfterImportEnv {
  EMAIL?: SendEmail;
  SITE_URL: string;
  ALERTS_FROM: string;
  NOTICES_FROM: string;
}

/**
 * Opens, retries or resolves the source's failure alert, then emails
 * subscribers about new records. A notice failure is logged, never thrown.
 * @param env The bindings.
 * @param db The database.
 * @param runId The import run that just finished.
 */
export async function afterImport(
  env: AfterImportEnv,
  db: Db,
  runId: string,
): Promise<void> {
  const finishedAt = new Date().toISOString();
  await alertAfterRun(db, mailerFor(env, env.ALERTS_FROM), runId, finishedAt);
  const notices = mailerFor(env, env.NOTICES_FROM);
  if (!notices) return;
  try {
    await sendNotices(db, notices, finishedAt);
  } catch (error) {
    console.error("Sending notices failed", error);
  }
}
