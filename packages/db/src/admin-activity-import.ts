/** An import run's counts, log and errors, for the job detail page. */
import type { Db } from "./index.ts";

/** An import run's detail, for a job that ran an import. */
export interface JobImportDetail {
  id: string;
  rangeFrom: string | null;
  rangeTo: string | null;
  pluginId: string;
  pluginVersion: string;
  meetingsListed: number;
  meetingsCreated: number;
  meetingsUpdated: number;
  meetingsFailed: number;
  meetingsSkipped: number;
  versionsAdded: number;
  /** The plugin's log lines, at most the last 200. */
  log: string[];
  /** Per-meeting errors, at most the first 100. */
  errors: { ref?: string; message: string }[];
}

/**
 * Parses a JSON array column, keeping only entries that pass a check.
 * @param json The stored text.
 * @param keep Whether an entry is the expected shape.
 * @returns The entries.
 */
function parseArray<T>(
  json: string,
  keep: (value: unknown) => value is T,
): T[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((entry) => keep(entry)) : [];
  } catch {
    return [];
  }
}

/**
 * Whether a value is a log line.
 * @param value Anything.
 * @returns True for a string.
 */
function isString(value: unknown): value is string {
  return typeof value === "string";
}

/**
 * Whether a value is a run error entry.
 * @param value Anything.
 * @returns True for an object with a string message.
 */
function isRunError(
  value: unknown,
): value is { ref?: string; message: string } {
  return (
    value !== null &&
    typeof value === "object" &&
    typeof (value as { message?: unknown }).message === "string"
  );
}

/**
 * Loads an import run's counts, log and errors.
 * @param db The database.
 * @param id The import run.
 * @returns Its detail, or null if it doesn't exist.
 */
export async function loadImportDetail(
  db: Db,
  id: string,
): Promise<JobImportDetail | null> {
  const row = await db
    .selectFrom("import_run")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return null;
  return {
    id: row.id,
    rangeFrom: row.range_from,
    rangeTo: row.range_to,
    pluginId: row.plugin_id,
    pluginVersion: row.plugin_version,
    meetingsListed: row.meetings_listed,
    meetingsCreated: row.meetings_created,
    meetingsUpdated: row.meetings_updated,
    meetingsFailed: row.meetings_failed,
    meetingsSkipped: row.meetings_skipped,
    versionsAdded: row.versions_added,
    log: parseArray(row.log, isString).slice(-200),
    errors: parseArray(row.errors, isRunError).slice(0, 100),
  };
}
