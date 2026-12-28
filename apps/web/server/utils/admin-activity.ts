/**
 * Shared pieces of the admin Activity API (issue #144): target links for
 * runs, and the job to queue when an admin retries a run.
 */
import {
  getActivityDetail,
  getMeetingTranscriptionState,
  jobDedupKeyForImport,
  jobDedupKeyForTranscription,
  LINK_CHECK_DEDUP_KEY,
  TRANSCRIPT_SCAN_DEDUP_KEY,
  type ActivityDetail,
  type BackgroundWorkRun,
  type Db,
  type JobRunPageFilter,
  type JobStatus,
} from "@pma/db";
import type { H3Event } from "h3";

import {
  activitySinceHours,
  parseActivityQuery,
  type ActivityStatus,
} from "../../shared/utils/activity-query.ts";
import type { ManualJobSpec } from "./job-queue";
import { meetingPath } from "./paths";

/** A run as the admin pages link and display it. */
export interface AdminActivityRun extends BackgroundWorkRun {
  /** The admin or public page for the run's target, if it has one. */
  targetPath: string | null;
}

/**
 * Adds the page link for a run's target.
 * @param run The run.
 * @returns The run with its target path.
 */
export function withTargetPath(run: BackgroundWorkRun): AdminActivityRun {
  let targetPath: string | null = null;
  if ((run.kind === "import" || run.kind === "backfill") && run.targetId) {
    targetPath = `/admin/sources/${run.targetId}`;
  } else if (run.kind === "transcription" && run.targetMeeting) {
    targetPath = `${meetingPath(run.targetMeeting)}#transcript`;
  }
  return { ...run, targetPath };
}

/**
 * Builds a retry of a targeted transcription, if the meeting can still be
 * transcribed.
 * @param db The database.
 * @param run The run to retry.
 * @param meetingId The meeting it transcribed.
 * @returns The job; throws 409 when the meeting can't be transcribed now.
 */
async function transcriptionRetry(
  db: Db,
  run: { id: string },
  meetingId: string,
): Promise<ManualJobSpec> {
  const state = await getMeetingTranscriptionState(db, meetingId);
  if (!state?.eligible) {
    throw createError({
      statusCode: 409,
      statusMessage:
        (state?.canRedoWithLabels
          ? "This meeting already has a transcript. To try again, choose Redo with speaker labels on its page."
          : state?.unavailableReason) ??
        "This meeting can't be transcribed now.",
    });
  }
  return {
    kind: "transcription",
    targetId: meetingId,
    dedupKey: jobDedupKeyForTranscription(meetingId),
    retryOf: run.id,
    message: (jobRunId) => ({ kind: "transcription", meetingId, jobRunId }),
  };
}

/**
 * Builds a retry of a source's import, if the source still exists.
 * @param db The database.
 * @param run The run to retry.
 * @param sourceId The source it imported.
 * @returns The job; throws 409 when the source is gone.
 */
async function importRetry(
  db: Db,
  run: { id: string },
  sourceId: string,
): Promise<ManualJobSpec> {
  const source = await db
    .selectFrom("source")
    .select(["id", "enabled"])
    .where("id", "=", sourceId)
    .executeTakeFirst();
  if (!source) {
    throw createError({
      statusCode: 409,
      statusMessage: "This run's source no longer exists.",
    });
  }
  if (!source.enabled)
    throw createError({
      statusCode: 409,
      statusMessage: "Enable this source before retrying its import.",
    });
  return {
    kind: "import",
    targetId: sourceId,
    dedupKey: jobDedupKeyForImport(sourceId),
    retryOf: run.id,
    message: (jobRunId) => ({ sourceId, trigger: "manual", jobRunId }),
  };
}

/**
 * Builds the manual job that retries a run: the same kind of work, for the
 * same target, linked to the run it retries.
 * @param db The database.
 * @param run The failed or partly failed run.
 * @returns The job to queue; throws 409 when the target can't run now.
 */
export function retrySpecFor(
  db: Db,
  run: Pick<BackgroundWorkRun, "id" | "kind" | "targetId">,
): Promise<ManualJobSpec> | ManualJobSpec {
  const targetId = run.targetId ?? "";
  if (run.kind === "transcription") {
    return transcriptionRetry(db, run, targetId);
  }
  if (run.kind === "import") return importRetry(db, run, targetId);
  if (run.kind === "link_check") {
    return {
      kind: "link_check",
      dedupKey: LINK_CHECK_DEDUP_KEY,
      retryOf: run.id,
      message: (jobRunId) => ({ kind: "hourly", jobRunId }),
    };
  }
  return {
    kind: "transcript_scan",
    dedupKey: TRANSCRIPT_SCAN_DEDUP_KEY,
    retryOf: run.id,
    message: (jobRunId) => ({ kind: "captions", jobRunId }),
  };
}

/** The statuses each status filter choice stands for; stuck is by deadline. */
const STATUS_GROUPS: Record<
  Exclude<ActivityStatus, "stuck">,
  readonly JobStatus[]
> = {
  active: ["queued", "running"],
  problems: ["failed", "partial"],
  queued: ["queued"],
  running: ["running"],
  succeeded: ["succeeded"],
  partial: ["partial"],
  failed: ["failed"],
  cancelled: ["cancelled"],
  paused: ["paused"],
};

/**
 * Turns the Activity page's query into a run filter.
 * @param query The request's query; see parseActivityQuery.
 * @param now The current time, for the time filter.
 * @returns The filter for listActivity.
 */
export function activityFilter(
  query: Record<string, unknown>,
  now: Date,
): JobRunPageFilter {
  const parsed = parseActivityQuery(query);
  const filter: JobRunPageFilter = { pageSize: 25, page: parsed.page };
  if (parsed.kind) filter.kinds = [parsed.kind];
  if (parsed.status === "stuck") filter.stuckAt = now.toISOString();
  else if (parsed.status) filter.statuses = STATUS_GROUPS[parsed.status];
  if (parsed.trigger) filter.trigger = parsed.trigger;
  if (parsed.target) filter.targetId = parsed.target;
  if (parsed.parent) filter.parentId = parsed.parent;
  if (parsed.since) {
    const hours = activitySinceHours[parsed.since];
    filter.queuedFrom = new Date(
      now.getTime() - hours * 60 * 60 * 1000,
    ).toISOString();
  }
  return filter;
}

/** A run's detail, with links for its target and its parts' targets. */
export type AdminActivityDetail = Omit<ActivityDetail, "run" | "children"> & {
  run: AdminActivityRun;
  children: AdminActivityRun[];
};

/**
 * Loads one run for its detail page.
 * @param event The current request.
 * @param id The job run TypeID.
 * @returns The run's detail; throws 404 for an unknown run.
 */
export async function loadActivityDetail(
  event: H3Event,
  id: string,
): Promise<AdminActivityDetail> {
  const detail = await getActivityDetail(useDb(event), id);
  if (!detail) {
    throw createError({ statusCode: 404, statusMessage: "No such run" });
  }
  return {
    ...detail,
    run: withTargetPath(detail.run),
    children: detail.children.map(withTargetPath),
  };
}
