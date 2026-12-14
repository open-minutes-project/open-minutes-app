import { listCurrentJobRuns, listRecentJobRuns } from "./job-run-queries.ts";
import type { JobRun } from "./job-run-types.ts";
import { selectInChunks } from "./limits.ts";
/**
 * The combined data behind the `/admin` Background work console (issue #116):
 * current and recent runs for each kind, plus the context an admin needs to
 * decide what to run.
 */
import { LINK_RECHECK_MS } from "./link-health.ts";
import type { JobKind, TranscriptionEngine } from "./schema.ts";
import { getTranscriptionEngine } from "./transcription-admin.ts";
import {
  budgetStop,
  type TranscriptionLimits,
} from "./transcription-budget.ts";
import {
  getTranscriptionUsage,
  type TranscriptionUsage,
} from "./transcription.ts";

/** A meeting a targeted transcription job points to. */
export interface JobTargetMeeting {
  id: string;
  title: string;
  startAt: string;
  timeZone: string;
}

/** A job run with the name of its target, when it has one. */
export interface BackgroundWorkRun extends JobRun {
  /** The source name for an import, or the meeting title for a transcription. */
  targetName: string | null;
  /** Meeting details for a targeted transcription, for linking to its page. */
  targetMeeting: JobTargetMeeting | null;
}

/** One kind's active and recently finished runs. */
export interface BackgroundWorkSection {
  current: BackgroundWorkRun[];
  recent: BackgroundWorkRun[];
}

/** Everything the `/admin` page needs for its three sections. */
export interface BackgroundWorkOverview {
  imports: BackgroundWorkSection & {
    enabledSources: number;
    failingSources: number;
    openAlerts: number;
  };
  transcriptions: BackgroundWorkSection & {
    engine: TranscriptionEngine;
    usage: TranscriptionUsage;
    limits: TranscriptionLimits;
    /** Why no new Workers AI job can start, or null when within budget. */
    budgetStop: string | null;
  };
  linkChecks: BackgroundWorkSection & {
    /** Links never checked or checked longer ago than the recheck window. */
    due: number;
    /** Links currently known to be broken. */
    broken: number;
  };
}

/** Options for loading the background work console. */
export interface BackgroundWorkOptions {
  /** The current time, for the budget and link check windows. */
  now?: Date;
  /** The Whisper audio limits configured on the ingest Worker. */
  limits: TranscriptionLimits;
  /** How many recent terminal runs to keep for each section. */
  recentLimit?: number;
}

/**
 * Adds target names to job runs. Imports name their source; targeted
 * transcriptions name their meeting.
 * @param db The database.
 * @param runs The runs to enrich.
 * @returns The runs in the same order.
 */
async function loadTargets(
  db: Parameters<typeof listCurrentJobRuns>[0],
  runs: readonly JobRun[],
): Promise<{
  sourceNames: Map<string, string>;
  meetingById: Map<string, JobTargetMeeting>;
}> {
  const sourceIds = [
    ...new Set(
      runs.flatMap((run) =>
        run.kind === "import" && run.targetId ? [run.targetId] : [],
      ),
    ),
  ];
  const meetingIds = [
    ...new Set(
      runs.flatMap((run) =>
        run.kind === "transcription" && run.targetId ? [run.targetId] : [],
      ),
    ),
  ];
  const [sources, meetings] = await Promise.all([
    selectInChunks(sourceIds, (ids) =>
      db
        .selectFrom("source")
        .select(["id", "name"])
        .where("id", "in", ids)
        .execute(),
    ),
    selectInChunks(meetingIds, (ids) =>
      db
        .selectFrom("meeting")
        .select(["id", "title", "start_at as startAt", "time_zone as timeZone"])
        .where("id", "in", ids)
        .execute(),
    ),
  ]);
  const sourceNames = new Map(
    sources.map((source) => [source.id, source.name]),
  );
  const meetingById = new Map(meetings.map((meeting) => [meeting.id, meeting]));
  return { sourceNames, meetingById };
}

/**
 * Adds target names to job runs. Imports name their source; targeted
 * transcriptions name their meeting.
 * @param db The database.
 * @param runs The runs to enrich.
 * @returns The runs in the same order.
 */
async function withTargets(
  db: Parameters<typeof listCurrentJobRuns>[0],
  runs: readonly JobRun[],
): Promise<BackgroundWorkRun[]> {
  const { sourceNames, meetingById } = await loadTargets(db, runs);
  return runs.map((run) => ({
    ...run,
    targetName:
      run.kind === "import" && run.targetId
        ? (sourceNames.get(run.targetId) ?? null)
        : run.kind === "transcription" && run.targetId
          ? (meetingById.get(run.targetId)?.title ?? null)
          : null,
    targetMeeting:
      run.kind === "transcription" && run.targetId
        ? (meetingById.get(run.targetId) ?? null)
        : null,
  }));
}

/**
 * Loads the summary counts and usage for all three Background work sections.
 * @param db The database.
 * @param now The current time.
 * @param limits The Whisper limits.
 * @returns The non-run context.
 */
async function loadWorkContext(
  db: Parameters<typeof listCurrentJobRuns>[0],
  now: Date,
  limits: TranscriptionLimits,
) {
  const dueBefore = new Date(now.getTime() - LINK_RECHECK_MS).toISOString();
  const [sourceStates, openAlerts, linkDue, linkBroken, usage, engine] =
    await Promise.all([
      db
        .selectFrom("source as s")
        .leftJoin("import_run as r", "r.id", "s.last_run_id")
        .select(["s.enabled", "r.status as lastStatus"])
        .execute(),
      db
        .selectFrom("source_alert")
        .select((eb) => eb.fn.countAll<number>().as("count"))
        .where("resolved_at", "is", null)
        .executeTakeFirstOrThrow(),
      db
        .selectFrom("link_check")
        .select((eb) => eb.fn.countAll<number>().as("count"))
        .where((eb) =>
          eb.or([
            eb("checked_at", "is", null),
            eb("checked_at", "<", dueBefore),
          ]),
        )
        .executeTakeFirstOrThrow(),
      db
        .selectFrom("link_check")
        .select((eb) => eb.fn.countAll<number>().as("count"))
        .where("status", "=", "broken")
        .executeTakeFirstOrThrow(),
      getTranscriptionUsage(db, now),
      getTranscriptionEngine(db),
    ]);
  return {
    sourceStates,
    openAlerts: Number(openAlerts.count),
    linkDue: Number(linkDue.count),
    linkBroken: Number(linkBroken.count),
    usage,
    engine,
    budgetStop: budgetStop(usage, limits),
  };
}

/**
 * Keeps only the requested kinds and the newest configured number of runs.
 * @param runs Runs ordered newest first.
 * @param kinds The kinds this section shows.
 * @param limit The most recent rows to return.
 * @returns The filtered runs.
 */
function recentFor(
  runs: readonly BackgroundWorkRun[],
  kinds: readonly JobKind[],
  limit: number,
): BackgroundWorkRun[] {
  return runs.filter((run) => kinds.includes(run.kind)).slice(0, limit);
}

/**
 * Loads the three Background work sections in one call.
 * @param db The database.
 * @param options The current time, Whisper limits and history size.
 * @returns Current and recent runs with their context.
 */
export async function getBackgroundWork(
  db: Parameters<typeof listCurrentJobRuns>[0],
  options: BackgroundWorkOptions,
): Promise<BackgroundWorkOverview> {
  const now = options.now ?? new Date();
  const recentLimit = options.recentLimit ?? 10;
  const [currentRuns, recentRuns, context] = await Promise.all([
    listCurrentJobRuns(db, { limit: 100 }),
    listRecentJobRuns(db, { limit: Math.max(recentLimit * 4, 50) }),
    loadWorkContext(db, now, options.limits),
  ]);
  const [current, recent] = await Promise.all([
    withTargets(db, currentRuns),
    withTargets(db, recentRuns),
  ]);
  const enabled = context.sourceStates.filter((source) => source.enabled === 1);
  const transcriptionKinds: readonly JobKind[] = [
    "transcript_scan",
    "transcription",
  ];
  const linkKinds: readonly JobKind[] = ["link_check"];
  return {
    imports: {
      enabledSources: enabled.length,
      failingSources: enabled.filter(
        (source) =>
          source.lastStatus === "failed" || source.lastStatus === "partial",
      ).length,
      openAlerts: context.openAlerts,
      current: current.filter((run) => run.kind === "import"),
      recent: recentFor(recent, ["import"], recentLimit),
    },
    transcriptions: {
      engine: context.engine,
      usage: context.usage,
      limits: options.limits,
      budgetStop: context.budgetStop,
      current: current.filter((run) => transcriptionKinds.includes(run.kind)),
      recent: recentFor(recent, transcriptionKinds, recentLimit),
    },
    linkChecks: {
      due: context.linkDue,
      broken: context.linkBroken,
      current: current.filter((run) => linkKinds.includes(run.kind)),
      recent: recentFor(recent, linkKinds, recentLimit),
    },
  };
}
