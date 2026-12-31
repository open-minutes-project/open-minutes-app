/**
 * The admin Schedule page (issue #144): each schedule with its last run, its
 * next run and its pause, and the sources turned off.
 */
import type { Db } from "./index.ts";
import { isJobRunStuck } from "./job-run-types.ts";
import { recentPushTotals, type PushTotals } from "./push-devices.ts";
import {
  listSchedulePauses,
  type SchedulePause,
  type SchedulePauses,
} from "./schedule-pauses.ts";
import {
  cronRunsInNextDay,
  nextScheduleRun,
  SCHEDULES,
  type ScheduleDefinition,
} from "./schedules.ts";
import type { JobStatus } from "./schema-imports.ts";

/** A schedule's last run. */
export interface ScheduleLastRun {
  id: string;
  status: JobStatus;
  stuck: boolean;
  queuedAt: string;
  finishedAt: string | null;
  /** For imports: how the round's runs ended, by status. */
  round: Partial<Record<JobStatus, number>> | null;
}

/** One row of the Schedule page. */
export interface ScheduleRow extends Omit<
  ScheduleDefinition,
  "crons" | "kind"
> {
  crons: string[];
  kind: ScheduleDefinition["kind"];
  /** The next run, ISO 8601. */
  nextRunAt: string;
  /** For a schedule that runs a few times a day: its runs in the next day. */
  runsInNextDay: string[];
  lastRun: ScheduleLastRun | null;
  /** Its own switch's pause. */
  pause: SchedulePause | null;
}

/** A source turned off, so the scheduler skips it. */
export interface ScheduleSourceOff {
  id: string;
  name: string;
  /** When it was last turned off, if that was recorded. */
  at: string | null;
  by: { name: string; email: string } | null;
}

/** The whole Schedule page. */
export interface SchedulePage {
  /** The switch for all scheduled work. */
  allPaused: SchedulePause | null;
  schedules: ScheduleRow[];
  sourcesOff: ScheduleSourceOff[];
  sourcesOn: number;
  /** Browser notifications in the last 30 days, for everyone together. */
  notifications: PushTotals;
}

/**
 * A schedule's latest run, and for imports how its round ended.
 * @param db The database.
 * @param schedule The schedule.
 * @param now The current time, to tell whether the run is stuck.
 * @returns Its last run, or null if it has none.
 */
async function lastRun(
  db: Db,
  schedule: ScheduleDefinition,
  now: Date,
): Promise<ScheduleLastRun | null> {
  if (!schedule.kind) return null;
  let query = db
    .selectFrom("job_run")
    .select(["id", "status", "queued_at", "finished_at", "deadline_at"])
    .where("kind", "=", schedule.kind)
    .where("parent_id", "is", null);
  if (schedule.kind !== "backfill") {
    query = query.where("trigger", "=", "schedule");
  }
  const run = await query
    .orderBy("queued_at", "desc")
    .orderBy("id", "desc")
    .limit(1)
    .executeTakeFirst();
  if (!run) return null;
  const base = {
    id: run.id,
    status: run.status,
    stuck: isJobRunStuck(
      { status: run.status, deadlineAt: run.deadline_at },
      now,
    ),
    queuedAt: run.queued_at,
    finishedAt: run.finished_at,
    round: null,
  };
  if (schedule.kind !== "import") return base;
  const counts = await db
    .selectFrom("job_run")
    .select(["status", (eb) => eb.fn.countAll<number>().as("n")])
    .where("kind", "=", "import")
    .where("trigger", "=", "schedule")
    .where("parent_id", "is", null)
    .where("queued_at", "=", run.queued_at)
    .groupBy("status")
    .execute();
  return {
    ...base,
    round: Object.fromEntries(counts.map((c) => [c.status, Number(c.n)])),
  };
}

/**
 * The sources turned off, with who last turned each off.
 * @param db The database.
 * @returns The sources, by name.
 */
async function listSourcesOff(db: Db): Promise<ScheduleSourceOff[]> {
  const rows = await db
    .selectFrom("source as s")
    .leftJoin(
      (eb) =>
        eb
          .selectFrom("audit_event")
          .select(["target_id", (e) => e.fn.max("at").as("at")])
          .where("action", "=", "source.pause")
          .groupBy("target_id")
          .as("latest"),
      (join) => join.onRef("latest.target_id", "=", "s.id"),
    )
    .leftJoin("audit_event as a", (join) =>
      join
        .onRef("a.target_id", "=", "s.id")
        .onRef("a.at", "=", "latest.at")
        .on("a.action", "=", "source.pause"),
    )
    .leftJoin("auth_user as u", "u.id", "a.actor_id")
    .select([
      "s.id",
      "s.name",
      "a.at",
      "u.name as userName",
      "u.email as userEmail",
    ])
    .where("s.enabled", "=", 0)
    .orderBy("s.name")
    .execute();
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    at: r.at ?? null,
    by:
      r.userName !== null && r.userEmail !== null
        ? { name: r.userName, email: r.userEmail }
        : null,
  }));
}

/**
 * Reads the Schedule page.
 * @param db The database.
 * @param now The current time.
 * @returns Every schedule, the pauses and the sources turned off.
 */
export async function getSchedulePage(
  db: Db,
  now: Date,
): Promise<SchedulePage> {
  const [pauses, runs, sourcesOff, on, notifications] = await Promise.all([
    listSchedulePauses(db),
    Promise.all(SCHEDULES.map(async (s) => await lastRun(db, s, now))),
    listSourcesOff(db),
    db
      .selectFrom("source")
      .select((eb) => eb.fn.countAll<number>().as("n"))
      .where("enabled", "=", 1)
      .executeTakeFirstOrThrow(),
    recentPushTotals(db, now),
  ]);
  return {
    allPaused: pauses.all,
    schedules: SCHEDULES.map((s, i) => toRow(s, runs[i] ?? null, pauses, now)),
    sourcesOff,
    sourcesOn: Number(on.n),
    notifications,
  };
}

/**
 * Shapes one schedule's row.
 * @param s The schedule.
 * @param last Its last run.
 * @param pauses Every switch.
 * @param now The current time.
 * @returns The row.
 */
function toRow(
  s: ScheduleDefinition,
  last: ScheduleLastRun | null,
  pauses: SchedulePauses,
  now: Date,
): ScheduleRow {
  const [only] = s.crons;
  return {
    ...s,
    crons: [...s.crons],
    nextRunAt: nextScheduleRun(s.crons, now),
    runsInNextDay:
      s.crons.length === 1 && only && !only.split(" ")[1]?.includes("*")
        ? cronRunsInNextDay(only, now)
        : [],
    lastRun: last,
    pause: pauses[s.key],
  };
}
