/**
 * The switch that stops suggestions from readers (ADR 0028), for when spam
 * outpaces review. Contributors' suggestions and problem reports go on.
 */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent, type Actor } from "./audit.ts";
import { getMeta, type Db } from "./index.ts";

const KEY = "reader_suggestions";
const PAUSED = "paused";

/**
 * Whether readers may send suggestions now.
 * @param db The database.
 * @returns True unless an admin stopped them.
 */
export async function readerSuggestionsOpen(db: Db): Promise<boolean> {
  return (await getMeta(db, KEY)) !== PAUSED;
}

/**
 * Builds the statements that stop or resume suggestions from readers.
 * @param db The database.
 * @param open Whether readers may send them.
 * @param actor The admin.
 * @param now The time, ISO 8601.
 * @returns The statements.
 */
export function buildSetReaderSuggestions(
  db: Db,
  open: boolean,
  actor: Actor,
  now: string,
): CompiledQuery[] {
  const value = open ? "open" : PAUSED;
  return [
    db
      .insertInto("app_meta")
      .values({ key: KEY, value })
      .onConflict((oc) => oc.column("key").doUpdateSet({ value }))
      .compile(),
    buildAuditEvent(db, {
      actor,
      action: open ? "suggestions.resume" : "suggestions.pause",
      targetId: KEY,
      now,
    }),
  ];
}
