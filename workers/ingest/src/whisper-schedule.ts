/**
 * Starts Whisper jobs (#37) within the transcription budget. Runs after each
 * caption lookup. Audio minutes are counted when a job starts, from the
 * Archive's file length, which is what Workers AI bills.
 */
import {
  finishTranscriptionJob,
  getTranscriptionUsage,
  listTranscriptionCandidates,
  startTranscriptionJob,
  type Db,
  type TranscriptionCandidate,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { readAudioInfo, type TranscribeParams } from "./whisper.ts";

/** Audio minutes Whisper may use. */
export interface TranscriptionLimits {
  /**
   * Per UTC day. Workers AI's free allocation is about 214 Whisper minutes a
   * day, so staying under it costs nothing.
   */
  dayMinutes: number;
  /** Per month: the spending cap, in audio minutes. */
  monthMinutes: number;
}

/** Share of the monthly cap after which no new job starts. */
export const PAUSE_AT = 0.9;

/** What starting jobs needs. */
export interface ScheduleDeps {
  db: Db;
  fetch: PluginFetch;
  /** Starts the Workflow; returns its instance ID. */
  start: (params: TranscribeParams) => Promise<string>;
  limits: TranscriptionLimits;
  now?: () => Date;
}

/** What one scheduling pass did. */
export interface ScheduleSummary {
  started: string[];
  /** Why it stopped early, if it did. */
  paused: string | null;
}

/**
 * Why no more jobs can start now, if that's so.
 * @param used Seconds used today and this month.
 * @param used.daySeconds Today.
 * @param used.monthSeconds This month.
 * @param limits The budget.
 * @param next The next job's seconds, if known.
 * @returns The reason, or null if the job fits.
 */
export function budgetStop(
  used: { daySeconds: number; monthSeconds: number },
  limits: TranscriptionLimits,
  next = 0,
): string | null {
  const month = limits.monthMinutes * 60 * PAUSE_AT;
  if (used.monthSeconds + next > month) {
    return "paused: approaching the monthly transcription cap";
  }
  const day = limits.dayMinutes * 60;
  // One long recording may run past the daily allowance, so a day with
  // nothing started still starts one.
  if (
    used.daySeconds >= day ||
    (used.daySeconds > 0 && used.daySeconds + next > day)
  ) {
    return "waiting: today's transcription allowance is used";
  }
  return null;
}

/**
 * Records a recording whose audio length can't be read as a failed job, so it
 * isn't looked at again for a week.
 * @param db The database.
 * @param candidate The recording.
 * @param now The current time.
 * @returns Nothing.
 */
async function recordUnreadable(
  db: Db,
  candidate: TranscriptionCandidate,
  now: Date,
): Promise<void> {
  await startTranscriptionJob(db, {
    youtube_id: candidate.youtubeId,
    workflow_id: "",
    archive_item: candidate.archiveItem,
    audio_file: candidate.audioFile,
    audio_seconds: 0,
    started_at: now.toISOString(),
  });
  await finishTranscriptionJob(db, candidate.youtubeId, {
    error: "The Archive's metadata has no size or length for the audio",
    at: now,
  });
}

/**
 * Starts jobs for the newest recordings that need one, until the budget
 * says stop.
 * @param deps What it runs against.
 * @param limit The most jobs to start in one pass.
 * @returns The recordings started, and why it stopped.
 */
export async function startTranscriptions(
  deps: ScheduleDeps,
  limit = 5,
): Promise<ScheduleSummary> {
  const now = deps.now?.() ?? new Date();
  const used = await getTranscriptionUsage(deps.db, now);
  const summary: ScheduleSummary = {
    started: [],
    paused: budgetStop(used, deps.limits),
  };
  if (summary.paused) return summary;
  const due = await listTranscriptionCandidates(deps.db, { now, limit });
  for (const candidate of due) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time, to stay polite to the Archive
    const info = await readAudioInfo(
      deps.fetch,
      candidate.archiveItem,
      candidate.audioFile,
    );
    if (!info) {
      // oxlint-disable-next-line no-await-in-loop -- see above
      await recordUnreadable(deps.db, candidate, now);
      continue;
    }
    summary.paused = budgetStop(used, deps.limits, info.seconds);
    if (summary.paused) break;
    const params: TranscribeParams = {
      youtubeId: candidate.youtubeId,
      archiveItem: candidate.archiveItem,
      audioFile: candidate.audioFile,
      ...info,
    };
    // oxlint-disable-next-line no-await-in-loop -- see above
    const workflowId = await deps.start(params);
    // oxlint-disable-next-line no-await-in-loop -- see above
    await startTranscriptionJob(deps.db, {
      youtube_id: candidate.youtubeId,
      workflow_id: workflowId,
      archive_item: candidate.archiveItem,
      audio_file: candidate.audioFile,
      audio_seconds: Math.ceil(info.seconds),
      started_at: now.toISOString(),
    });
    used.daySeconds += info.seconds;
    used.monthSeconds += info.seconds;
    summary.started.push(candidate.youtubeId);
  }
  return summary;
}
