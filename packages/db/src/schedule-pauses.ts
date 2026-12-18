/**
 * Pause switches for scheduled work (issue #144), kept in `app_meta` and
 * checked by the ingest Worker's scheduler: one for all scheduled work and
 * one for each schedule. A switch records who paused it and when. Pausing
 * stops scheduled work only; an admin can still run work now.
 */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent, type Actor } from "./audit.ts";
import type { Db } from "./index.ts";
import { SCHEDULES, type ScheduleKey } from "./schedules.ts";

/** A pause switch: all scheduled work, or one schedule. */
export type SchedulePauseTarget = "all" | ScheduleKey;

/** Every pause switch. */
export const SCHEDULE_PAUSE_TARGETS: readonly SchedulePauseTarget[] = [
  "all",
  ...SCHEDULES.map((s) => s.key),
];

/** Who paused a switch, and when. */
export interface SchedulePause {
  at: string;
  by: { id: string; name: string; email: string } | null;
}

/** Each switch's pause, or null while it's on. */
export type SchedulePauses = Record<SchedulePauseTarget, SchedulePause | null>;

/** The stored value of a pause. */
interface StoredPause {
  at: string;
  by: string;
}

/**
 * The `app_meta` key of a switch.
 * @param target The switch.
 * @returns Its key.
 */
function pauseKey(target: SchedulePauseTarget): string {
  return `schedule_pause:${target}`;
}

/**
 * Whether a value names a pause switch.
 * @param value A route parameter or request field.
 * @returns True for a switch.
 */
export function isSchedulePauseTarget(
  value: unknown,
): value is SchedulePauseTarget {
  return SCHEDULE_PAUSE_TARGETS.includes(value as SchedulePauseTarget);
}

/**
 * Reads a stored pause.
 * @param value The `app_meta` value.
 * @returns The pause, or null if it can't be read.
 */
function readPause(value: string): StoredPause | null {
  try {
    const parsed = JSON.parse(value) as Partial<StoredPause>;
    return typeof parsed.at === "string" && typeof parsed.by === "string"
      ? { at: parsed.at, by: parsed.by }
      : null;
  } catch {
    return null;
  }
}

/**
 * Reads every switch, with the admin who paused each.
 * @param db The database.
 * @returns Each switch's pause, or null while it's on.
 */
export async function listSchedulePauses(db: Db): Promise<SchedulePauses> {
  const rows = await db
    .selectFrom("app_meta")
    .select(["key", "value"])
    .where(
      "key",
      "in",
      SCHEDULE_PAUSE_TARGETS.map((target) => pauseKey(target)),
    )
    .execute();
  const stored = new Map(
    rows.flatMap((row) => {
      const pause = readPause(row.value);
      return pause ? [[row.key, pause] as const] : [];
    }),
  );
  const ids = [...new Set([...stored.values()].map((p) => p.by))];
  const users =
    ids.length === 0
      ? []
      : await db
          .selectFrom("auth_user")
          .select(["id", "name", "email"])
          .where("id", "in", ids)
          .execute();
  const byId = new Map(users.map((u) => [u.id, u]));
  const pauses = {} as SchedulePauses;
  for (const target of SCHEDULE_PAUSE_TARGETS) {
    const pause = stored.get(pauseKey(target));
    pauses[target] = pause
      ? { at: pause.at, by: byId.get(pause.by) ?? null }
      : null;
  }
  return pauses;
}

/**
 * Whether a schedule is paused, on its own switch or the one for all work.
 * @param db The database.
 * @param key The schedule.
 * @returns True while it's paused.
 */
export async function isSchedulePaused(
  db: Db,
  key: ScheduleKey,
): Promise<boolean> {
  const row = await db
    .selectFrom("app_meta")
    .select("key")
    .where("key", "in", [pauseKey("all"), pauseKey(key)])
    .executeTakeFirst();
  return row !== undefined;
}

/** A change to one switch. */
export interface SchedulePauseChange {
  target: SchedulePauseTarget;
  paused: boolean;
  actor: Actor;
  at: string;
}

/**
 * Builds the statements that pause or resume a switch, with its audit
 * event. Run them in one D1 batch.
 * @param db The database.
 * @param change The change.
 * @returns The statements.
 */
export function buildSetSchedulePause(
  db: Db,
  change: SchedulePauseChange,
): CompiledQuery[] {
  const key = pauseKey(change.target);
  const audit = buildAuditEvent(db, {
    actor: change.actor,
    action: change.paused ? "schedule.pause" : "schedule.resume",
    targetId: `schedule:${change.target}`,
    now: change.at,
  });
  if (!change.paused) {
    return [db.deleteFrom("app_meta").where("key", "=", key).compile(), audit];
  }
  const value = JSON.stringify({ at: change.at, by: change.actor.id });
  return [
    db
      .insertInto("app_meta")
      .values({ key, value })
      .onConflict((oc) => oc.column("key").doNothing())
      .compile(),
    audit,
  ];
}
