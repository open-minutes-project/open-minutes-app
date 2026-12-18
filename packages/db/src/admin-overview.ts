/**
 * The data behind the admin Overview (issue #144): health counts for every
 * kind of background work and the "Needs attention" list.
 */
import {
  loadWorkContext,
  withJobTargets,
  type BackgroundWorkRun,
} from "./admin-jobs.ts";
import { backfillProgress } from "./backfill-plan.ts";
import type { Db } from "./index.ts";
import {
  getJobRunHealth,
  listJobRunPage,
  type JobRunHealth,
} from "./job-run-page.ts";
import { countPendingProposals } from "./proposals.ts";
import type { BackfillStatus, TranscriptionEngine } from "./schema.ts";
import type { TranscriptionLimits } from "./transcription-budget.ts";
import type { TranscriptionUsage } from "./transcription.ts";

/** A failing source, with the alert that says so. */
export interface AttentionSource {
  sourceId: string;
  sourceName: string;
  kind: "failing" | "empty";
  openedAt: string;
}

/** A backfill that is under way, paused or stopped by failures. */
export interface OverviewBackfill {
  id: string;
  sourceId: string;
  sourceName: string;
  status: BackfillStatus;
  /** From 0 to 1. */
  progress: number;
  lastError: string | null;
}

/** Everything the admin Overview shows. */
export interface AdminOverview {
  jobs: JobRunHealth;
  sources: { enabled: number; failing: number; openAlerts: number };
  backfills: {
    /** Active or paused. */
    open: OverviewBackfill[];
    failed: OverviewBackfill[];
  };
  transcription: {
    engine: TranscriptionEngine;
    usage: TranscriptionUsage;
    limits: TranscriptionLimits;
    budgetStop: string | null;
  };
  links: { due: number; broken: number };
  reviews: { pending: number };
  attention: {
    /** Runs that have stopped reporting, oldest first. */
    stuckRuns: BackgroundWorkRun[];
    /** Runs that failed or partly failed in the last day, newest first. */
    failedRuns: BackgroundWorkRun[];
    alerts: AttentionSource[];
  };
}

/**
 * Loads open and failed backfills with their sources and progress.
 * @param db The database.
 * @returns The backfills, newest first.
 */
async function loadBackfills(db: Db): Promise<OverviewBackfill[]> {
  const rows = await db
    .selectFrom("source_backfill as b")
    .innerJoin("source as s", "s.id", "b.source_id")
    .select([
      "b.id",
      "b.source_id as sourceId",
      "s.name as sourceName",
      "b.status",
      "b.range_from",
      "b.range_to",
      "b.cursor",
      "b.last_error as lastError",
    ])
    .where("b.status", "in", ["active", "paused", "failed"])
    .orderBy("b.created_at", "desc")
    .limit(50)
    .execute();
  return rows.map((row) => ({
    id: row.id,
    sourceId: row.sourceId,
    sourceName: row.sourceName,
    status: row.status,
    progress: backfillProgress(row),
    lastError: row.lastError,
  }));
}

/**
 * Loads the open source alerts with their source names, oldest first.
 * @param db The database.
 * @returns The alerts, at most 20.
 */
function loadAlerts(db: Db): Promise<AttentionSource[]> {
  return db
    .selectFrom("source_alert as a")
    .innerJoin("source as s", "s.id", "a.source_id")
    .select([
      "a.source_id as sourceId",
      "s.name as sourceName",
      "a.kind",
      "a.opened_at as openedAt",
    ])
    .where("a.resolved_at", "is", null)
    .orderBy("a.opened_at")
    .limit(20)
    .execute();
}

/**
 * Loads the admin Overview: job health, source and backfill state,
 * transcription budget, links, reviews and what needs attention.
 * @param db The database.
 * @param options The current time and the Whisper limits.
 * @param options.now The current time.
 * @param options.limits The Whisper audio limits.
 * @returns The overview.
 */
export async function getAdminOverview(
  db: Db,
  options: { now: Date; limits: TranscriptionLimits },
): Promise<AdminOverview> {
  const dayAgo = new Date(options.now.getTime() - 86_400_000).toISOString();
  const nowIso = options.now.toISOString();
  const [jobs, context, backfills, alerts, recent, stuck, pending] =
    await Promise.all([
      getJobRunHealth(db, dayAgo, nowIso),
      loadWorkContext(db, options.now, options.limits),
      loadBackfills(db),
      loadAlerts(db),
      listJobRunPage(
        db,
        { statuses: ["failed", "partial"], finishedFrom: dayAgo, pageSize: 10 },
        options.now,
      ),
      listJobRunPage(db, { stuckAt: nowIso, pageSize: 10 }, options.now),
      countPendingProposals(db),
    ]);
  const [failedRuns, stuckRuns] = await Promise.all([
    withJobTargets(db, recent.rows),
    withJobTargets(db, stuck.rows),
  ]);
  const enabled = context.sourceStates.filter((s) => s.enabled === 1);
  return {
    jobs,
    sources: {
      enabled: enabled.length,
      failing: enabled.filter(
        (s) => s.lastStatus === "failed" || s.lastStatus === "partial",
      ).length,
      openAlerts: context.openAlerts,
    },
    backfills: {
      open: backfills.filter((b) => b.status !== "failed"),
      failed: backfills.filter((b) => b.status === "failed"),
    },
    transcription: {
      engine: context.engine,
      usage: context.usage,
      limits: options.limits,
      budgetStop: context.budgetStop,
    },
    links: { due: context.linkDue, broken: context.linkBroken },
    reviews: { pending },
    attention: { stuckRuns, failedRuns, alerts },
  };
}
