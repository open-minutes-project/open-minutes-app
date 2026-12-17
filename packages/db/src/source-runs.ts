/** A source's import runs, for its admin page. */
import type { Db } from "./index.ts";
import type { ImportTrigger } from "./schema.ts";
import type { SourceRunRef } from "./sources.ts";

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
  /** The backfill this run was a chunk of, if any. */
  backfillId: string | null;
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
      "backfill_id as backfillId",
    ])
    .where("source_id", "=", id)
    .orderBy("started_at", "desc")
    .limit(limit)
    .execute();
  return rows.map((r) =>
    Object.assign(r, { errors: parseRunErrors(r.errors) }),
  );
}
