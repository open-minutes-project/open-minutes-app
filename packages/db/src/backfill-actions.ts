/** An admin's pause, resume and cancel of a backfill, each audited. */
import type { D1Database } from "@cloudflare/workers-types";
import type { CompiledQuery } from "kysely";

import { buildAuditEvent, type Actor } from "./audit.ts";
import { syncBackfillRun } from "./backfill-runs.ts";
import { getBackfill } from "./backfills.ts";
import type { Db } from "./index.ts";
import type { BackfillStatus } from "./schema-imports.ts";

/** What an admin can do to a backfill, and from which states. */
const TRANSITIONS = {
  pause: { from: ["active"], to: "paused" },
  resume: { from: ["paused", "failed"], to: "active" },
  cancel: { from: ["active", "paused", "failed"], to: "cancelled" },
} as const satisfies Record<
  string,
  { from: readonly BackfillStatus[]; to: BackfillStatus }
>;

/** An admin's action on a backfill. */
export type BackfillAction = keyof typeof TRANSITIONS;

/**
 * Pauses, resumes or cancels a backfill, with its audit event. A paused
 * backfill finishes the chunk in progress, then waits.
 * @param d1 The D1 binding.
 * @param db The database.
 * @param input The backfill, action, admin and time.
 * @param input.id The backfill.
 * @param input.action What to do.
 * @param input.actor The admin.
 * @param input.now The time, ISO 8601.
 * @returns The new status, or null when the action doesn't apply.
 */
export async function changeBackfill(
  d1: D1Database,
  db: Db,
  input: { id: string; action: BackfillAction; actor: Actor; now: string },
): Promise<BackfillStatus | null> {
  const { id, action, actor, now } = input;
  const b = await getBackfill(db, id);
  const rule = TRANSITIONS[action];
  if (!b || !(rule.from as readonly BackfillStatus[]).includes(b.status)) {
    return null;
  }
  const ends = rule.to === "cancelled";
  const statements: CompiledQuery[] = [
    db
      .updateTable("source_backfill")
      .set({
        status: rule.to,
        updated_at: now,
        ...(action === "resume" ? { failures: 0, last_error: null } : {}),
        ...(ends ? { finished_at: now } : { finished_at: null }),
      })
      .where("id", "=", id)
      .where("status", "=", b.status)
      .compile(),
    buildAuditEvent(db, {
      actor,
      action: `source.backfill.${action}`,
      targetId: b.source_id,
      before: { backfillId: id, status: b.status },
      after: { backfillId: id, status: rule.to },
      now,
    }),
  ];
  await d1.batch(
    statements.map((s) =>
      d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
  await syncBackfillRun(db, id, now);
  return rule.to;
}
