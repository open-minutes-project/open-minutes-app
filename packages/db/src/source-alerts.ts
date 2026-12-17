/**
 * Failure alerts for sources. After each run, a source's latest
 * runs decide whether to open an alert (N problem runs in a row), resolve it
 * (a healthy run), or do nothing. One open alert per source, so an ongoing
 * failure is emailed once.
 */
import type { Db } from "./index.ts";
import type { ImportStatus, SourceAlertKind } from "./schema.ts";
import { newTypeId } from "./typeid.ts";

/** How one finished run went, for alerting. */
export type RunHealth = "ok" | "failed" | "empty";

/**
 * Classifies a finished run. A partial run listed meetings and stored some,
 * so it isn't a broken source.
 * @param run The run's status and how many meetings it listed.
 * @param run.status The run's status.
 * @param run.meetingsListed Meetings the listing returned.
 * @param expectsMeetings Whether the source should always list some.
 * @returns The run's health.
 */
export function runHealth(
  run: { status: ImportStatus; meetingsListed: number },
  expectsMeetings: boolean,
): RunHealth {
  if (run.status === "failed") return "failed";
  if (expectsMeetings && run.meetingsListed === 0) return "empty";
  return "ok";
}

/** An alert that's still open. */
export interface OpenAlert {
  id: string;
  kind: SourceAlertKind;
  notified: boolean;
}

/** What to do after a run. */
export type AlertDecision =
  | { action: "none" }
  | { action: "open"; kind: SourceAlertKind }
  | { action: "resolve"; alert: OpenAlert }
  | { action: "retry"; alert: OpenAlert };

/**
 * Decides what a run means for a source's alert.
 * @param recent Health of the latest finished runs, newest first.
 * @param threshold Problem runs in a row that open an alert.
 * @param open The source's open alert, if any.
 * @returns What to do.
 */
export function decideAlert(
  recent: readonly RunHealth[],
  threshold: number,
  open: OpenAlert | null,
): AlertDecision {
  const latest = recent[0];
  if (latest === undefined) return { action: "none" };
  if (latest === "ok") {
    return open ? { action: "resolve", alert: open } : { action: "none" };
  }
  if (open) {
    return open.notified
      ? { action: "none" }
      : { action: "retry", alert: open };
  }
  const streak = recent.slice(0, threshold);
  if (streak.length < threshold || streak.includes("ok")) {
    return { action: "none" };
  }
  // Any failure in the streak makes it a failing source; else it's empty.
  return {
    action: "open",
    kind: streak.includes("failed") ? "failing" : "empty",
  };
}

/** A recent run, as an alert email lists it. */
export interface AlertRun {
  id: string;
  status: ImportStatus;
  startedAt: string;
  meetingsListed: number;
  /** The run's first error message, if any. */
  firstError: string | null;
}

/** An alert to email about. */
export interface AlertChange {
  /** `opened` and `retry` warn the owner; `resolved` says it's fixed. */
  change: "opened" | "retry" | "resolved";
  alertId: string;
  kind: SourceAlertKind;
  source: { id: string; name: string };
  /** The runs that make up the problem streak, newest first. */
  runs: AlertRun[];
}

/**
 * Loads a source's latest finished, non-replay runs.
 * @param db The database.
 * @param sourceId The source.
 * @param limit How many.
 * @returns The runs, newest first.
 */
async function latestRuns(
  db: Db,
  sourceId: string,
  limit: number,
): Promise<AlertRun[]> {
  const rows = await db
    .selectFrom("import_run")
    .select(["id", "status", "started_at", "meetings_listed", "errors"])
    .where("source_id", "=", sourceId)
    .where("trigger", "!=", "replay")
    .where("backfill_id", "is", null)
    .where("status", "!=", "running")
    .orderBy("started_at", "desc")
    .orderBy("id", "desc")
    .limit(limit)
    .execute();
  return rows.map((r) => {
    const errors = JSON.parse(r.errors) as { message?: string }[];
    return {
      id: r.id,
      status: r.status,
      startedAt: r.started_at,
      meetingsListed: r.meetings_listed,
      firstError: errors[0]?.message ?? null,
    };
  });
}

/**
 * Applies a decision to the database.
 * @param db The database.
 * @param sourceId The source.
 * @param decision What to do.
 * @param at The run that prompted it, and the time.
 * @param at.runId The run.
 * @param at.now The time, ISO 8601.
 * @returns The alert's ID and kind, or null if nothing changed.
 */
async function applyDecision(
  db: Db,
  sourceId: string,
  decision: AlertDecision,
  at: { runId: string; now: string },
): Promise<{ id: string; kind: SourceAlertKind } | null> {
  if (decision.action === "none") return null;
  if (decision.action === "open") {
    const id = newTypeId("source_alert");
    await db
      .insertInto("source_alert")
      .values({
        id,
        source_id: sourceId,
        kind: decision.kind,
        opened_run_id: at.runId,
        opened_at: at.now,
      })
      .execute();
    return { id, kind: decision.kind };
  }
  if (decision.action === "resolve") {
    await db
      .updateTable("source_alert")
      .set({ resolved_run_id: at.runId, resolved_at: at.now })
      .where("id", "=", decision.alert.id)
      .execute();
  }
  return decision.alert;
}

/**
 * Checks a source's alert after one of its runs finishes, and records any
 * change. Replays never change alerts.
 * @param db The database.
 * @param runId The run that just finished.
 * @param now The time, ISO 8601.
 * @returns What to email about, or null when there's nothing to send.
 */
export async function evaluateSourceAlert(
  db: Db,
  runId: string,
  now: string,
): Promise<AlertChange | null> {
  const run = await db
    .selectFrom("import_run as r")
    .innerJoin("source as s", "s.id", "r.source_id")
    .select(["r.trigger", "s.id", "s.name"])
    .select(["s.alert_after_runs", "s.expects_meetings"])
    .where("r.id", "=", runId)
    .executeTakeFirstOrThrow();
  if (run.trigger === "replay") return null;
  const runs = await latestRuns(db, run.id, run.alert_after_runs);
  const health = runs.map((r) => runHealth(r, run.expects_meetings === 1));
  const openRow = await db
    .selectFrom("source_alert")
    .select(["id", "kind", "notified_at"])
    .where("source_id", "=", run.id)
    .where("resolved_at", "is", null)
    .executeTakeFirst();
  const open = openRow
    ? { id: openRow.id, kind: openRow.kind, notified: !!openRow.notified_at }
    : null;
  const decision = decideAlert(health, run.alert_after_runs, open);
  const alert = await applyDecision(db, run.id, decision, { runId, now });
  if (!alert) return null;
  // Only say it's fixed if the owner heard it was broken.
  if (decision.action === "resolve" && !open?.notified) return null;
  const change = {
    open: "opened",
    retry: "retry",
    resolve: "resolved",
  } as const;
  return {
    change: change[decision.action as keyof typeof change],
    alertId: alert.id,
    kind: alert.kind,
    source: { id: run.id, name: run.name },
    runs: decision.action === "resolve" ? runs.slice(0, 1) : runs,
  };
}

/**
 * Records that the owner was emailed about an alert, so it isn't sent again.
 * @param db The database.
 * @param alertId The alert.
 * @param now The time, ISO 8601.
 */
export async function markAlertNotified(
  db: Db,
  alertId: string,
  now: string,
): Promise<void> {
  await db
    .updateTable("source_alert")
    .set({ notified_at: now })
    .where("id", "=", alertId)
    .execute();
}
