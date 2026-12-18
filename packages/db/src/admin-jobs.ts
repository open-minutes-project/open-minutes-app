/**
 * Job runs with their targets, and the counts behind the admin Overview
 * (issues #116 and #144).
 */
import type { Db } from "./index.ts";
import type { JobRun } from "./job-run-types.ts";
import { selectInChunks } from "./limits.ts";
import { LINK_RECHECK_MS } from "./link-health.ts";
import { getTranscriptionEngine } from "./transcription-admin.ts";
import {
  budgetStop,
  type TranscriptionLimits,
} from "./transcription-budget.ts";
import { getTranscriptionUsage } from "./transcription.ts";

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

/**
 * Adds target names to job runs. Imports name their source; targeted
 * transcriptions name their meeting.
 * @param db The database.
 * @param runs The runs to enrich.
 * @returns The runs in the same order.
 */
async function loadTargets(
  db: Db,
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
export async function withJobTargets(
  db: Db,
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
 * Loads the source, link and transcription counts behind the Overview.
 * @param db The database.
 * @param now The current time.
 * @param limits The Whisper limits.
 * @returns The non-run context.
 */
export async function loadWorkContext(
  db: Db,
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
