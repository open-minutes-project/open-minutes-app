/** Starts or queues the engine selected for a targeted transcription. */
import {
  budgetStop,
  getTranscriptionUsage,
  queueTranscriptionJob,
  startTranscriptionJob,
  type Db,
  type MeetingTranscriptionRecording,
  type TranscriptionEngine,
  type TranscriptionLimits,
} from "@pma/db";

import type { TargetAudio } from "./targeted-audio.ts";
import {
  failed,
  type TargetedTranscriptionOutcome,
} from "./targeted-outcome.ts";
import type { TranscribeParams } from "./whisper.ts";

/** Audio details for the engine selected by the admin. */
export type EngineAudio = TargetAudio | { audioSource: "youtube" };

/** Engine-related dependencies shared by targeted transcription. */
export interface TargetedEngineDeps {
  db: Db;
  limits: TranscriptionLimits;
  /** Whether Cohere's API key is set. */
  cohereReady?: boolean;
  /** Starts the transcription Workflow; returns its instance ID. */
  start: (params: TranscribeParams) => Promise<string>;
}

/**
 * Starts a Workflow engine for one recording and records its running job.
 * @param deps The database and Workflow starter.
 * @param recording The meeting's video artifact.
 * @param audio The Archive audio details.
 * @param engine The Workflow engine.
 * @param jobRunId The durable job run carrying the request.
 * @param now The current time.
 * @returns The running outcome.
 */
async function startWorkflow(
  deps: TargetedEngineDeps,
  recording: MeetingTranscriptionRecording,
  audio: TargetAudio,
  engine: "workers-ai" | "cohere-api",
  jobRunId: string,
  now: Date,
): Promise<TargetedTranscriptionOutcome> {
  const params: TranscribeParams = {
    youtubeId: recording.youtubeId,
    archiveItem: audio.archiveItem,
    audioFile: audio.audioFile,
    bytes: audio.bytes,
    seconds: audio.seconds,
    engine,
    jobRunId,
  };
  const workflowId = await deps.start(params);
  await startTranscriptionJob(deps.db, {
    youtube_id: recording.youtubeId,
    workflow_id: workflowId,
    archive_item: audio.archiveItem,
    audio_file: audio.audioFile,
    audio_seconds: Math.ceil(audio.seconds),
    started_at: now.toISOString(),
    engine,
    jobRunId,
  });
  return { status: "running", summary: { outcome: "started", engine } };
}

/**
 * Queues a worker job with a discriminated Archive or YouTube source.
 * @param deps The database.
 * @param recording The meeting's video artifact.
 * @param audio The selected audio source and details.
 * @param jobRunId The durable job run carrying the request.
 * @param now The current time.
 * @returns The queued outcome.
 */
async function queueForWorker(
  deps: TargetedEngineDeps,
  recording: MeetingTranscriptionRecording,
  audio: EngineAudio,
  jobRunId: string,
  now: Date,
): Promise<TargetedTranscriptionOutcome> {
  await queueTranscriptionJob(
    deps.db,
    audio.audioSource === "archive"
      ? {
          youtubeId: recording.youtubeId,
          audioSource: "archive",
          archiveItem: audio.archiveItem,
          audioFile: audio.audioFile,
          audioSeconds: audio.seconds,
        }
      : {
          youtubeId: recording.youtubeId,
          audioSource: "youtube",
          audioSeconds: 0,
        },
    "worker",
    now,
    jobRunId,
  );
  return {
    status: "running",
    summary: { outcome: "queued_for_worker", engine: "worker" },
  };
}

/**
 * Finds a Workers AI budget stop, if one applies.
 * @param deps The database and budget.
 * @param now The current time.
 * @param seconds The recording length.
 * @returns The pause message, or null when the job may start.
 */
async function budgetPause(
  deps: TargetedEngineDeps,
  now: Date,
  seconds: number,
): Promise<string | null> {
  const used = await getTranscriptionUsage(deps.db, now);
  return budgetStop(used, deps.limits, seconds);
}

/**
 * Starts or queues the chosen transcription engine for one recording.
 * @param deps The database, budget, engine and Workflow starter.
 * @param recording The meeting's video artifact.
 * @param audio The selected audio details.
 * @param jobRunId The durable job run carrying the request.
 * @param now The current time.
 * @param engine The selected transcription engine.
 * @returns Whether an engine now owns the work, or a readable failure.
 */
export async function startEngine(
  deps: TargetedEngineDeps,
  recording: MeetingTranscriptionRecording,
  audio: EngineAudio,
  jobRunId: string,
  now: Date,
  engine: TranscriptionEngine,
): Promise<TargetedTranscriptionOutcome> {
  if (engine === "worker") {
    return await queueForWorker(deps, recording, audio, jobRunId, now);
  }
  if (audio.audioSource !== "archive") {
    return failed(
      "This recording is only available for a transcription worker.",
      "audio",
    );
  }
  if (engine === "cohere-api" && !deps.cohereReady) {
    return failed("COHERE_API_KEY isn't set on the ingest Worker.", "engine", {
      engine,
    });
  }
  if (engine === "workers-ai") {
    const paused = await budgetPause(deps, now, audio.seconds);
    if (paused) {
      return {
        status: "failed",
        error: paused,
        summary: { outcome: "budget_stopped", paused, engine },
      };
    }
  }
  return await startWorkflow(deps, recording, audio, engine, jobRunId, now);
}
