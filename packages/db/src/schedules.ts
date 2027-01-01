/**
 * The ingest Worker's schedules (issue #144): the cron strings in its
 * cloudflare.config.ts, what each queues, and when each runs next. A test in the
 * ingest Worker checks that these crons match its config.
 */
import type { JobKind } from "./schema-imports.ts";

/** Imports, the transcript search and backfills: four times a day. */
export const IMPORT_CRON = "0 0,4,12,18 * * *";

/** The link check and backfills: every hour at half past. */
export const LINK_CHECK_CRON = "30 * * * *";

/** Scheduled work an admin can pause on its own. */
export type ScheduleKey =
  | "imports"
  | "transcript_scan"
  | "link_check"
  | "backfills"
  | "notifications";

/** One schedule, as the Schedule page lists it. */
export interface ScheduleDefinition {
  key: ScheduleKey;
  label: string;
  /** How often, in plain words. */
  cadence: string;
  /** What each run queues. */
  queues: string;
  /** The cron strings that start it, in UTC. */
  crons: readonly string[];
  /** The kind of job run it records; null when it records none. */
  kind: JobKind | null;
  /** The admin job route that runs it now, when it has one. */
  runNow: "imports" | "transcripts" | "links" | null;
}

/** Every schedule, in the order the Schedule page lists them. */
export const SCHEDULES: readonly ScheduleDefinition[] = [
  {
    key: "imports",
    label: "Imports",
    cadence: "4 times a day",
    queues: "An import of every source that's turned on.",
    crons: [IMPORT_CRON],
    kind: "import",
    runNow: "imports",
  },
  {
    key: "transcript_scan",
    label: "Transcript search",
    cadence: "4 times a day, after the imports",
    queues:
      "A search for captions and transcripts of new recordings, which starts transcriptions within the budget.",
    crons: [IMPORT_CRON],
    kind: "transcript_scan",
    runNow: "transcripts",
  },
  {
    key: "link_check",
    label: "Link check",
    cadence: "Every hour, at half past",
    queues:
      "A check of published links, with Internet Archive lookups for broken ones.",
    crons: [LINK_CHECK_CRON],
    kind: "link_check",
    runNow: "links",
  },
  {
    key: "backfills",
    label: "Backfills",
    cadence: "Every hour, and with the imports",
    queues:
      "The next chunk of any backfill that has none queued. Each chunk then queues the next one itself. Once a week for each source, the imports also start a recheck of its last six months, for late minutes and replaced files.",
    crons: [IMPORT_CRON, LINK_CHECK_CRON],
    kind: "backfill",
    runNow: null,
  },
  {
    key: "notifications",
    label: "Browser notifications",
    cadence: "Every hour, at half past",
    queues:
      "A notification for each device whose owner's favorites have news, between 8 a.m. and 9 p.m. in the public body's time zone. News that comes while this is paused isn't sent once it's over a day old.",
    crons: [LINK_CHECK_CRON],
    kind: null,
    runNow: null,
  },
];

/**
 * Reads a cron field that is a number, a list of numbers or `*`.
 * @param field The field.
 * @param max The largest value it can take.
 * @returns The values it matches.
 */
function cronValues(field: string, max: number): number[] {
  if (field === "*") return Array.from({ length: max + 1 }, (_, i) => i);
  const values = field.split(",").map(Number);
  if (values.some((v) => !Number.isInteger(v) || v < 0 || v > max)) {
    throw new Error(`Unsupported cron field: ${field}`);
  }
  return values;
}

/**
 * When a daily cron (minute and hour fields only) next runs after a moment.
 * @param cron Such as `"0 0,4,12,18 * * *"`, in UTC.
 * @param after The moment to look after.
 * @returns The next run.
 */
export function nextCronRun(cron: string, after: Date): Date {
  const [minute = "", hour = "", ...rest] = cron.split(" ");
  if (rest.join(" ") !== "* * *") {
    throw new Error(`Unsupported cron: ${cron}`);
  }
  const minutes = cronValues(minute, 59);
  const hours = cronValues(hour, 23);
  const start = new Date(after);
  start.setUTCSeconds(0, 0);
  for (let step = 1; step <= 48 * 60; step++) {
    const at = new Date(start.getTime() + step * 60_000);
    if (
      minutes.includes(at.getUTCMinutes()) &&
      hours.includes(at.getUTCHours())
    ) {
      return at;
    }
  }
  throw new Error(`No run within two days: ${cron}`);
}

/**
 * When a schedule next runs: the soonest of its crons.
 * @param crons Its cron strings.
 * @param after The moment to look after.
 * @returns The next run, ISO 8601.
 */
export function nextScheduleRun(crons: readonly string[], after: Date): string {
  const times = crons.map((cron) => nextCronRun(cron, after).getTime());
  return new Date(Math.min(...times)).toISOString();
}

/**
 * Every run of a schedule in the day after a moment, for listing the times
 * of a schedule that runs a few times a day.
 * @param cron A daily cron.
 * @param after The moment to look after.
 * @returns The runs, ISO 8601, soonest first.
 */
export function cronRunsInNextDay(cron: string, after: Date): string[] {
  const end = after.getTime() + 24 * 3_600_000;
  const runs: string[] = [];
  let at = nextCronRun(cron, after);
  while (at.getTime() <= end) {
    runs.push(at.toISOString());
    at = nextCronRun(cron, at);
  }
  return runs;
}
