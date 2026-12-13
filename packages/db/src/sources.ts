/**
 * Source health for the admin sources page (issue #29): each source with its
 * bodies, last successful import and recent failures, and its run history.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type { ImportStatus, ImportTrigger, SourceAlertKind } from "./schema.ts";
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

/** One entry of a run's `errors`. */
export interface RunError {
  ref?: string;
  message: string;
}

/** One import run, for a source's history. */
export interface SourceRun extends SourceRunRef {
  trigger: ImportTrigger;
  pluginVersion: string;
  finishedAt: string | null;
  meetingsListed: number;
  meetingsCreated: number;
  meetingsUpdated: number;
  meetingsFailed: number;
  versionsAdded: number;
  errors: RunError[];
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
}

/**
 * Parses a run's stored `errors`, tolerating anything unexpected.
 * @param json The column's JSON.
 * @returns The errors.
 */
function parseRunErrors(json: string): RunError[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? (value as RunError[]) : [];
  } catch {
    return [{ message: json }];
  }
}

/**
 * A source's latest runs, newest first.
 * @param db The database.
 * @param id The source.
 * @param limit How many runs.
 * @returns The runs.
 */
export async function listSourceRuns(
  db: Db,
  id: string,
  limit = 25,
): Promise<SourceRun[]> {
  const rows = await db
    .selectFrom("import_run")
    .select([
      "id",
      "status",
      "trigger",
      "plugin_version as pluginVersion",
      "started_at as startedAt",
      "finished_at as finishedAt",
      "meetings_listed as meetingsListed",
      "meetings_created as meetingsCreated",
      "meetings_updated as meetingsUpdated",
      "meetings_failed as meetingsFailed",
      "versions_added as versionsAdded",
      "errors",
    ])
    .where("source_id", "=", id)
    .orderBy("started_at", "desc")
    .limit(limit)
    .execute();
  return rows.map((r) =>
    Object.assign(r, { errors: parseRunErrors(r.errors) }),
  );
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
      "enabled",
      "lookback_days as lookbackDays",
      "lookahead_days as lookaheadDays",
      "alert_after_runs as alertAfterRuns",
      "expects_meetings",
      "title_rules",
      "last_success_at as lastSuccessAt",
    ])
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  const [bodies, runs, openAlert] = await Promise.all([
    db
      .selectFrom("source_body as sb")
      .innerJoin("body as b", "b.id", "sb.body_id")
      .select(["sb.scheme", "sb.value", "b.id as bodyId", "b.name as bodyName"])
      .where("sb.source_id", "=", id)
      .orderBy("sb.scheme")
      .orderBy("sb.value")
      .execute(),
    listSourceRuns(db, id),
    db
      .selectFrom("source_alert")
      .select(["kind", "opened_at as openedAt", "notified_at as notifiedAt"])
      .where("source_id", "=", id)
      .where("resolved_at", "is", null)
      .executeTakeFirst(),
  ]);
  const { expects_meetings, title_rules, ...fields } = row;
  return Object.assign(fields, {
    titleRules: parseTitleRules(title_rules),
    enabled: row.enabled === 1,
    expectsMeetings: expects_meetings === 1,
    openAlert: openAlert ?? null,
    bodies,
    runs,
  });
}
