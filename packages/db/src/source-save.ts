/**
 * Writes for adding or editing a source from the admin pages (issue #29).
 * Settings are checked against the plugin's `configSchema` by the caller,
 * which has the plugins; this module only builds the statements.
 */
import type { CompiledQuery } from "kysely";

import type { Db } from "./index.ts";
import type { TitleRule } from "./title-rules.ts";
import { newTypeId } from "./typeid.ts";

/** What the admin enters for a source. */
export interface SourceInput {
  pluginId: string;
  name: string;
  /** The settings as a JSON object, already validated. */
  config: string;
  enabled: boolean;
  lookbackDays: number;
  lookaheadDays: number;
  /** Alert after this many problem runs in a row. */
  alertAfterRuns: number;
  /** Whether a run listing no meetings is a problem. */
  expectsMeetings: boolean;
  bodies: { scheme: string; value: string; bodyId: string }[];
  /** Route or skip meetings by title, first match wins. */
  titleRules: TitleRule[];
}

/**
 * Builds the statements that add a source, or replace an existing one's
 * settings and body mappings. Run them in one D1 batch so a source is never
 * left half-saved.
 * @param db The database, for building queries.
 * @param input The source's fields.
 * @param options Which source to edit (omit to add one) and the time.
 * @param options.id The source to edit.
 * @param options.now The current time, as ISO 8601.
 * @returns The source's ID and the statements to run.
 */
export function buildSaveSource(
  db: Db,
  input: SourceInput,
  options: { id?: string | undefined; now: string },
): { id: string; statements: CompiledQuery[] } {
  const id = options.id ?? newTypeId("source");
  const fields = {
    plugin_id: input.pluginId,
    name: input.name,
    config: input.config,
    enabled: input.enabled ? 1 : 0,
    lookback_days: input.lookbackDays,
    lookahead_days: input.lookaheadDays,
    alert_after_runs: input.alertAfterRuns,
    expects_meetings: input.expectsMeetings ? 1 : 0,
    title_rules: JSON.stringify(input.titleRules),
    updated_at: options.now,
  };
  const statements: CompiledQuery[] = [
    options.id
      ? db.updateTable("source").set(fields).where("id", "=", id).compile()
      : db
          .insertInto("source")
          .values({ id, ...fields, created_at: options.now })
          .compile(),
    db.deleteFrom("source_body").where("source_id", "=", id).compile(),
  ];
  if (input.bodies.length > 0) {
    statements.push(
      db
        .insertInto("source_body")
        .values(
          input.bodies.map((b) => ({
            source_id: id,
            scheme: b.scheme,
            value: b.value,
            body_id: b.bodyId,
          })),
        )
        .compile(),
    );
  }
  return { id, statements };
}

/**
 * When a body's records were last confirmed: the latest successful import of
 * any source mapped to it.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @returns An ISO 8601 time, or `null` if no source has succeeded for it.
 */
export async function getBodyLastVerifiedAt(
  db: Db,
  bodyId: string,
): Promise<string | null> {
  const row = await db
    .selectFrom("source_body as sb")
    .innerJoin("source as s", "s.id", "sb.source_id")
    .select((eb) => eb.fn.max("s.last_success_at").as("lastVerifiedAt"))
    .where("sb.body_id", "=", bodyId)
    .executeTakeFirst();
  return row?.lastVerifiedAt ?? null;
}
