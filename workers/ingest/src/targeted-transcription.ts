/**
 * Processes one admin's targeted transcription of a meeting: check for
 * captions first, then queue or start speech-to-text when the recording has
 * usable Archive audio and the chosen engine can run it.
 */
import {
  budgetStop,
  getMeetingTranscriptionTarget,
  getTranscriptionEngine,
  getTranscriptionUsage,
  queueTranscriptionJob,
  recordCaptionCheck,
  startTranscriptionJob,
  transcriptBlocksSpeechToText,
  type CaptionCheckTable,
  type Db,
  type MeetingTranscriptionRecording,
  type TranscriptionEngine,
  type TranscriptionLimits,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { checkRecording } from "./captions.ts";
import { readTargetAudio, type TargetAudio } from "./targeted-audio.ts";
import {
  failed,
  type FailedOutcome,
  type TargetedTranscriptionOutcome,
} from "./targeted-outcome.ts";
import type { TranscribeParams } from "./whisper.ts";

export type { TargetedTranscriptionOutcome } from "./targeted-outcome.ts";

/** What targeted transcription runs against. */
export interface TargetedTranscriptionDeps {
  db: Db;
  fetch: PluginFetch;
  limits: TranscriptionLimits;
  /** Whether Cohere's API key is set. */
  cohereReady?: boolean;
  /** Starts the transcription Workflow; returns its instance ID. */
  start: (params: TranscribeParams) => Promise<string>;
  now?: () => Date;
}

/**
 * Describes an error for the job's readable error column.
 * @param error Anything thrown.
 * @returns Its message.
 */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Checks the Internet Archive for captions and records the lookup. A fresh
 * lookup ignores the scheduled candidate's recent-check window.
 * @param deps The database, polite fetch and clock.
 * @param recording The meeting's video artifact.
 * @param meetingId The meeting.
 * @param now The current time.
 * @returns The recorded check, or a readable failure.
 */
async function checkTargetCaptions(
  deps: TargetedTranscriptionDeps,
  recording: MeetingTranscriptionRecording,
  meetingId: string,
  now: Date,
): Promise<
  { ok: true; check: CaptionCheckTable } | { ok: false; failure: FailedOutcome }
> {
  try {
    const check = await checkRecording(
      { db: deps.db, fetch: deps.fetch, now: () => now },
      {
        artifactId: recording.artifactId,
        meetingId,
        youtubeId: recording.youtubeId,
        sequence: recording.sequence,
        lastOutcome: recording.captionCheck?.outcome ?? null,
      },
    );
    await recordCaptionCheck(deps.db, check);
    return { ok: true, check };
  } catch (error) {
    await recordCaptionCheck(deps.db, {
      youtube_id: recording.youtubeId,
      checked_at: now.toISOString(),
      outcome: "failed",
      archive_item: null,
      audio_file: null,
    });
    return {
      ok: false,
      failure: failed(
        "Couldn't check the Internet Archive for captions: " + message(error),
        "captions",
      ),
    };
  }
}

/**
 * Returns a no-op outcome when a retry already started this recording job.
 * @param recording The meeting's video artifact.
 * @param jobRunId The current durable request.
 * @returns A running outcome, a duplicate failure, or null to continue.
 */
function existingJobOutcome(
  recording: MeetingTranscriptionRecording,
  jobRunId: string,
): TargetedTranscriptionOutcome | null {
  const active = recording.transcriptionJob;
  if (
    active?.jobRunId === jobRunId &&
    (active.status === "queued" || active.status === "running")
  ) {
    return {
      status: "running",
      summary: {
        outcome: active.status === "queued" ? "queued_for_worker" : "started",
        engine: active.engine,
      },
    };
  }
  if (active?.status === "queued" || active?.status === "running") {
    return failed(
      "Another transcription is already queued or running for this recording.",
      "duplicate",
    );
  }
  return null;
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
  deps: TargetedTranscriptionDeps,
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
 * Starts or queues the chosen transcription engine for one recording.
 * @param deps The database, budget, engine and Workflow starter.
 * @param recording The meeting's video artifact.
 * @param audio The Archive audio details.
 * @param jobRunId The durable job run carrying the request.
 * @param now The current time.
 * @param engine The selected transcription engine.
 * @returns Whether an engine now owns the work, or a readable failure.
 */
async function startEngine(
  deps: TargetedTranscriptionDeps,
  recording: MeetingTranscriptionRecording,
  audio: TargetAudio,
  jobRunId: string,
  now: Date,
  engine: TranscriptionEngine,
): Promise<TargetedTranscriptionOutcome> {
  if (engine === "worker") {
    const recordingJob = {
      youtubeId: recording.youtubeId,
      archiveItem: audio.archiveItem,
      audioFile: audio.audioFile,
      audioSeconds: audio.seconds,
    };
    await queueTranscriptionJob(deps.db, recordingJob, "worker", now, jobRunId);
    return {
      status: "running",
      summary: { outcome: "queued_for_worker", engine },
    };
  }
  if (engine === "cohere-api" && !deps.cohereReady) {
    return failed("COHERE_API_KEY isn't set on the ingest Worker.", "engine", {
      engine,
    });
  }
  if (engine === "workers-ai") {
    const used = await getTranscriptionUsage(deps.db, now);
    const paused = budgetStop(used, deps.limits, audio.seconds);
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

/**
 * Processes one targeted meeting transcription.
 * @param deps The database, polite fetch, budget, engine and Workflow starter.
 * @param meetingId The meeting the admin asked to transcribe.
 * @param jobRunId The durable job run carrying the request.
 * @returns The terminal outcome, or "running" once Workflow or a worker owns it.
 */
export async function runTargetedTranscription(
  deps: TargetedTranscriptionDeps,
  meetingId: string,
  jobRunId: string,
): Promise<TargetedTranscriptionOutcome> {
  const now = deps.now?.() ?? new Date();
  const [target, engine] = await Promise.all([
    getMeetingTranscriptionTarget(deps.db, meetingId),
    getTranscriptionEngine(deps.db),
  ]);
  if (!target) return failed("The meeting no longer exists.", "meeting");
  if (
    target.existingTranscript &&
    transcriptBlocksSpeechToText(target.existingTranscript, engine)
  ) {
    return {
      status: "succeeded",
      summary: {
        outcome: "already_transcribed",
        transcript: target.existingTranscript.origin,
      },
    };
  }
  if (!target.recording) {
    return failed(
      target.hasUnsupportedRecording
        ? "This recording isn't hosted on YouTube, so the caption and transcription pipeline can't process it."
        : "No recording of this meeting was found.",
      "recording",
    );
  }
  const recording = target.recording;
  const existing = existingJobOutcome(recording, jobRunId);
  if (existing) return existing;
  const checked = await checkTargetCaptions(deps, recording, meetingId, now);
  if (!checked.ok) return checked.failure;
  if (checked.check.outcome === "captions" && engine !== "worker") {
    return {
      status: "succeeded",
      summary: {
        outcome: "captions",
        imported: 1,
        youtubeId: recording.youtubeId,
      },
    };
  }
  const audio = await readTargetAudio(deps.fetch, checked.check);
  if (!audio.ok) return audio.failure;
  return await startEngine(deps, recording, audio.audio, jobRunId, now, engine);
}
