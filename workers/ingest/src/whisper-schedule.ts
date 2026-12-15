/**
 * Starts transcription jobs after each caption lookup, with the engine an
 * admin chose. Workers AI jobs stay within the budget: audio minutes are
 * counted when a job starts, from the Archive's file length, which is what
 * Workers AI bills. Worker jobs are queued for a worker to claim.
 */
import {
  budgetStop,
  countWorkerBacklog,
  finishTranscriptionJob,
  getTranscriptionEngine,
  getTranscriptionUsage,
  listQueuedJobs,
  listTranscriptionCandidates,
  queueTranscriptionJob,
  startTranscriptionJob,
  type ArchiveTranscriptionCandidate,
  type Db,
  type TranscriptionLimits,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { readAudioInfo, type TranscribeParams } from "./whisper.ts";

export { budgetStop, type TranscriptionLimits };

/** What starting jobs needs. */
export interface ScheduleDeps {
  db: Db;
  fetch: PluginFetch;
  /** Starts the Workflow; returns its instance ID. */
  start: (params: TranscribeParams) => Promise<string>;
  limits: TranscriptionLimits;
  /** Whether Cohere's API key is set. */
  cohereReady?: boolean;
  now?: () => Date;
}

/** What one scheduling pass did. */
export interface ScheduleSummary {
  started: string[];
  /** Why it stopped early, if it did. */
  paused: string | null;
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
  candidate: ArchiveTranscriptionCandidate,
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

/** Most worker jobs waiting at once, so a long-offline worker's queue stays short. */
const WORKER_BACKLOG = 20;

/** An Archive recording whose audio length is known, ready to start. */
type Ready = ArchiveTranscriptionCandidate & { bytes: number; seconds: number };

/**
 * Reads an Archive recording's audio length, recording it as failed when the
 * metadata is unusable.
 * @param deps What it runs against.
 * @param candidate The recording.
 * @param now The current time.
 * @returns The ready recording, or null after recording an unreadable one.
 */
async function readReadyArchive(
  deps: ScheduleDeps,
  candidate: ArchiveTranscriptionCandidate,
  now: Date,
): Promise<Ready | null> {
  const info = await readAudioInfo(
    deps.fetch,
    candidate.archiveItem,
    candidate.audioFile,
  );
  if (info) return { ...candidate, ...info };
  await recordUnreadable(deps.db, candidate, now);
  return null;
}

/**
 * Reads each recording's audio length, recording the unreadable ones as
 * failed.
 * @param deps What it runs against.
 * @param due The recordings.
 * @param now The current time.
 * @yields {Ready} Each recording whose length is known.
 */
async function* withAudioInfo(
  deps: ScheduleDeps,
  due: ArchiveTranscriptionCandidate[],
  now: Date,
): AsyncGenerator<Ready> {
  for (const candidate of due) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time, to stay polite to the Archive
    const ready = await readReadyArchive(deps, candidate, now);
    if (ready) yield ready;
  }
}

/**
 * Queues new recordings for transcription workers, keeping the queue short.
 * @param deps What it runs against.
 * @param now The current time.
 * @returns The recordings queued.
 */
async function queueForWorkers(
  deps: ScheduleDeps,
  now: Date,
): Promise<ScheduleSummary> {
  const room = WORKER_BACKLOG - (await countWorkerBacklog(deps.db));
  if (room <= 0) {
    return { started: [], paused: "waiting: the worker queue is full" };
  }
  const due = await listTranscriptionCandidates(deps.db, {
    now,
    limit: room,
    includeCaptions: true,
    includeYouTube: true,
  });
  const started: string[] = [];
  for (const candidate of due) {
    if (candidate.audioSource === "youtube") {
      // oxlint-disable-next-line no-await-in-loop -- one at a time
      await queueTranscriptionJob(deps.db, candidate, "worker", now);
      started.push(candidate.youtubeId);
      continue;
    }
    // oxlint-disable-next-line no-await-in-loop -- one at a time, to stay polite to the Archive
    const ready = await readReadyArchive(deps, candidate, now);
    if (!ready) continue;
    // oxlint-disable-next-line no-await-in-loop -- see above
    await queueTranscriptionJob(
      deps.db,
      { ...candidate, audioSeconds: ready.seconds },
      "worker",
      now,
    );
    started.push(candidate.youtubeId);
  }
  return { started, paused: null };
}

/**
 * Starts one recording's Workflow and records the job.
 * @param deps What it runs against.
 * @param r The recording.
 * @param engine The engine.
 * @param now The current time.
 * @returns Nothing.
 */
async function startOne(
  deps: ScheduleDeps,
  r: Ready,
  engine: "workers-ai" | "cohere-api",
  now: Date,
): Promise<void> {
  const params: TranscribeParams = {
    youtubeId: r.youtubeId,
    archiveItem: r.archiveItem,
    audioFile: r.audioFile,
    bytes: r.bytes,
    seconds: r.seconds,
    engine,
  };
  const workflowId = await deps.start(params);
  await startTranscriptionJob(deps.db, {
    youtube_id: r.youtubeId,
    workflow_id: workflowId,
    archive_item: r.archiveItem,
    audio_file: r.audioFile,
    audio_seconds: Math.ceil(r.seconds),
    started_at: now.toISOString(),
    engine,
  });
}

/**
 * Starts jobs with the engine an admin chose: first recordings queued for it
 * (to redo a transcript), then the newest recordings without one, until the
 * Workers AI budget says stop. For transcription workers, queues them.
 * @param deps What it runs against.
 * @param limit The most jobs to start in one pass.
 * @returns The recordings started, and why it stopped.
 */
export async function startTranscriptions(
  deps: ScheduleDeps,
  limit = 5,
): Promise<ScheduleSummary> {
  const now = deps.now?.() ?? new Date();
  const engine = await getTranscriptionEngine(deps.db);
  if (engine === "worker") return await queueForWorkers(deps, now);
  if (engine === "cohere-api" && !deps.cohereReady) {
    return { started: [], paused: "paused: COHERE_API_KEY isn't set" };
  }
  const used =
    engine === "workers-ai" ? await getTranscriptionUsage(deps.db, now) : null;
  const summary: ScheduleSummary = {
    started: [],
    paused: used ? budgetStop(used, deps.limits) : null,
  };
  if (summary.paused) return summary;
  const queued = await listQueuedJobs(deps.db, engine, limit);
  const fresh = await listTranscriptionCandidates(deps.db, {
    now,
    limit: limit - queued.length,
  });
  for await (const r of withAudioInfo(deps, [...queued, ...fresh], now)) {
    summary.paused = used ? budgetStop(used, deps.limits, r.seconds) : null;
    if (summary.paused) break;
    await startOne(deps, r, engine, now);
    if (used) {
      used.daySeconds += r.seconds;
      used.monthSeconds += r.seconds;
    }
    summary.started.push(r.youtubeId);
  }
  return summary;
}
