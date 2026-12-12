/**
 * The host services a plugin gets (README "The context"): fetch, a logger
 * kept with the run, and a key-value cache scoped to the source.
 */
import type { Db } from "@pma/db";
import type { LogFields, PluginCache, PluginLogger } from "@pma/source-sdk";

/** Log lines kept per run, so a noisy plugin can't bloat the row. */
const MAX_LOG_LINES = 500;

/** A log line the plugin wrote. */
export interface LogLine {
  level: "debug" | "info" | "warn" | "error";
  message: string;
  fields?: LogFields;
}

/**
 * A logger that keeps lines for the import run.
 * @param lines The array to append to.
 * @returns The logger.
 */
export function createRunLogger(lines: LogLine[]): PluginLogger {
  const write =
    (level: LogLine["level"]) => (message: string, fields?: LogFields) => {
      if (lines.length < MAX_LOG_LINES) {
        lines.push(fields ? { level, message, fields } : { level, message });
      }
    };
  return {
    debug: write("debug"),
    info: write("info"),
    warn: write("warn"),
    error: write("error"),
  };
}

/**
 * The plugin's cache, stored in D1 per source.
 * @param db The database.
 * @param sourceId The source the cache belongs to.
 * @param now The current time.
 * @returns The cache.
 */
export function createSourceCache(
  db: Db,
  sourceId: string,
  now: () => Date,
): PluginCache {
  return {
    async get(key) {
      const row = await db
        .selectFrom("source_cache")
        .select(["value", "expires_at"])
        .where("source_id", "=", sourceId)
        .where("key", "=", key)
        .executeTakeFirst();
      if (!row) return;
      const expired =
        row.expires_at !== null && row.expires_at <= now().toISOString();
      if (expired) return;
      return row.value;
    },
    async put(key, value, options) {
      const expires =
        options?.ttlSeconds === undefined
          ? null
          : new Date(now().getTime() + options.ttlSeconds * 1000).toISOString();
      await db
        .insertInto("source_cache")
        .values({ source_id: sourceId, key, value, expires_at: expires })
        .onConflict((oc) =>
          oc
            .columns(["source_id", "key"])
            .doUpdateSet({ value, expires_at: expires }),
        )
        .execute();
    },
    async delete(key) {
      await db
        .deleteFrom("source_cache")
        .where("source_id", "=", sourceId)
        .where("key", "=", key)
        .execute();
    },
  };
}
