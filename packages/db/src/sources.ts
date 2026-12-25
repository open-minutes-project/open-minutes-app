/**
 * Source health for the admin sources page: each source with its
 * bodies, last successful import and recent failures, and its run history.
 */
import { sql } from "kysely";

import { listSourceBackfills, type BackfillSummary } from "./backfill-list.ts";
import type { Db } from "./index.ts";
import type { ImportStatus, SourceAlertKind } from "./schema.ts";
import { listSourceRuns, type SourceRun } from "./source-runs.ts";
import { parseTitleRules, type TitleRule } from "./title-rules.ts";
import { parseTypeId } from "./typeid.ts";

/** How many of a source's latest runs count as "recent". */
export const RECENT_RUNS = 10;

export interface SourceRunRef {
  id: string;
  status: ImportStatus;
  startedAt: string;
}

/** One row of the sources list. */
export interface SourceHealth {
  id: string;
  pluginId: string;
  name: string;
  enabled: boolean;
  bodies: { id: string; name: string }[];
  lastSuccessAt: string | null;
  lastRun: SourceRunRef | null;
  /** Failed or partial runs among the latest `RECENT_RUNS`. */
  recentFailures: number;
  /** The last run failed or was partial: the admin has something to fix. */
  failing: boolean;
}

/**
 * Counts failed and partial runs among each source's latest runs.
 * @param db The database.
 * @returns Failure counts by source ID.
 */
async function recentFailureCounts(db: Db): Promise<Map<string, number>> {
  const ranked = db
    .selectFrom("import_run")
    .select([
      "source_id",
      "status",
      sql<number>`row_number() over (partition by source_id order by started_at desc)`.as(
        "position",
      ),
    ])
    // A backfill's chunks aren't the source's routine health.
    .where("backfill_id", "is", null)
    .as("ranked");
  const rows = await db
    .selectFrom(ranked)
    .select(["source_id", (eb) => eb.fn.countAll<number>().as("failures")])
    .where("position", "<=", RECENT_RUNS)
    .where("status", "in", ["failed", "partial"])
    .groupBy("source_id")
    .execute();
  return new Map(rows.map((r) => [r.source_id, Number(r.failures)]));
}

/**
 * Loads the bodies each source is mapped to.
 * @param db The database.
 * @returns Distinct bodies by source ID, by name.
 */
async function sourceBodies(
  db: Db,
): Promise<Map<string, SourceHealth["bodies"]>> {
  const rows = await db
    .selectFrom("source_body as sb")
    .innerJoin("body as b", "b.id", "sb.body_id")
    .select(["sb.source_id", "b.id", "b.name"])
    .distinct()
    .orderBy("b.name")
    .execute();
  const bodies = new Map<string, SourceHealth["bodies"]>();
  for (const { source_id, id, name } of rows) {
    bodies.set(source_id, [...(bodies.get(source_id) ?? []), { id, name }]);
  }
  return bodies;
}

/**
 * Every source with its health, failing sources first, then by name.
 * @param db The database.
 * @returns The sources list.
 */
export async function listSourceHealth(db: Db): Promise<SourceHealth[]> {
  const [rows, failures, bodies] = await Promise.all([
    db
      .selectFrom("source as s")
      .leftJoin("import_run as r", "r.id", "s.last_run_id")
      .select([
        "s.id",
        "s.plugin_id as pluginId",
        "s.name",
        "s.enabled",
        "s.last_success_at as lastSuccessAt",
        "r.id as runId",
        "r.status as runStatus",
        "r.started_at as runStartedAt",
      ])
      .orderBy("s.name")
      .execute(),
    recentFailureCounts(db),
    sourceBodies(db),
  ]);
  const sources = rows.map(
    ({ runId, runStatus, runStartedAt, enabled, ...source }) => {
      const lastRun =
        runId && runStatus && runStartedAt
          ? { id: runId, status: runStatus, startedAt: runStartedAt }
          : null;
      return Object.assign(source, {
        enabled: enabled === 1,
        bodies: bodies.get(source.id) ?? [],
        lastRun,
        recentFailures: failures.get(source.id) ?? 0,
        failing: lastRun?.status === "failed" || lastRun?.status === "partial",
      });
    },
  );
  // Stable sort keeps the name order within each group.
  return sources.toSorted((a, b) => Number(b.failing) - Number(a.failing));
}

/** A body identifier the plugin emits, mapped to a body in the app. */
export interface SourceBodyMapping {
  scheme: string;
  value: string;
  bodyId: string;
  bodyName: string;
}

/** One source with everything its admin page edits and shows. */
export interface SourceDetail {
  editVersion: number;
  id: string;
  pluginId: string;
  name: string;
  /** The settings as stored: a JSON object. */
  config: string;
  enabled: boolean;
  lookbackDays: number;
  lookaheadDays: number;
  alertAfterRuns: number;
  expectsMeetings: boolean;
  lastSuccessAt: string | null;
  /** The ongoing problem the owner was alerted about, if any. */
  openAlert: {
    kind: SourceAlertKind;
    openedAt: string;
    notifiedAt: string | null;
  } | null;
  bodies: SourceBodyMapping[];
  titleRules: TitleRule[];
  runs: SourceRun[];
  /** History imports, newest first. */
  backfills: BackfillSummary[];
  /** The source's earliest date: routine runs never list before it. */
  earliestDate: string | null;
}

/**
 * A source's body mappings.
 * @param db The database.
 * @param id The source.
 * @returns The mappings, by scheme and value.
 */
async function listSourceBodies(
  db: Db,
  id: string,
): Promise<SourceBodyMapping[]> {
  return await db
    .selectFrom("source_body as sb")
    .innerJoin("body as b", "b.id", "sb.body_id")
    .select(["sb.scheme", "sb.value", "b.id as bodyId", "b.name as bodyName"])
    .where("sb.source_id", "=", id)
    .orderBy("sb.scheme")
    .orderBy("sb.value")
    .execute();
}

/**
 * One source with its body mappings and latest runs.
 * @param db The database.
 * @param id A source TypeID, such as from a URL.
 * @returns The source, or `undefined` if the ID is malformed or unknown.
 */
export async function getSourceDetail(
  db: Db,
  id: string,
): Promise<SourceDetail | undefined> {
  if (!parseTypeId(id, "source")) return undefined;
  const row = await db
    .selectFrom("source")
    .select([
      "id",
      "plugin_id as pluginId",
      "name",
      "config",
      "edit_version as editVersion",
      "enabled",
      "lookback_days as lookbackDays",
      "lookahead_days as lookaheadDays",
      "alert_after_runs as alertAfterRuns",
      "expects_meetings",
      "title_rules",
      "last_success_at as lastSuccessAt",
      "earliest_date as earliestDate",
    ])
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  const [bodies, runs, openAlert, backfills] = await Promise.all([
    listSourceBodies(db, id),
    listSourceRuns(db, id),
    db
      .selectFrom("source_alert")
      .select(["kind", "opened_at as openedAt", "notified_at as notifiedAt"])
      .where("source_id", "=", id)
      .where("resolved_at", "is", null)
      .executeTakeFirst(),
    listSourceBackfills(db, id),
  ]);
  const { expects_meetings, title_rules, ...fields } = row;
  return Object.assign(fields, {
    titleRules: parseTitleRules(title_rules),
    enabled: row.enabled === 1,
    expectsMeetings: expects_meetings === 1,
    openAlert: openAlert ?? null,
    bodies,
    runs,
    backfills,
  });
}
