/**
 * Processes one admin's targeted transcription of a meeting: check for
 * captions first, then queue or start speech-to-text when the recording has
 * usable Archive audio and the chosen engine can run it.
 */
import {
  getMeetingTranscriptionTarget,
  getTranscriptionEngine,
  recordCaptionCheck,
  transcriptBlocksSpeechToText,
  type CaptionCheckTable,
  type MeetingTranscriptionRecording,
  type MeetingTranscriptionTarget,
  type TranscriptionEngine,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { checkRecording } from "./captions.ts";
import { readTargetAudio } from "./targeted-audio.ts";
import {
  startEngine,
  type EngineAudio,
  type TargetedEngineDeps,
} from "./targeted-engines.ts";
import {
  failed,
  type FailedOutcome,
  type TargetedTranscriptionOutcome,
} from "./targeted-outcome.ts";

export type { TargetedTranscriptionOutcome } from "./targeted-outcome.ts";

/** What targeted transcription runs against. */
export interface TargetedTranscriptionDeps extends TargetedEngineDeps {
  fetch: PluginFetch;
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

/** A meeting with a recording that can proceed to a fresh Archive check. */
type ReadyTarget = MeetingTranscriptionTarget & {
  recording: MeetingTranscriptionRecording;
};

/**
 * Checks transcript and recording gates before doing any network work.
 * @param target The loaded meeting target.
 * @param engine The selected engine.
 * @returns The runnable target, or the terminal reason it cannot run.
 */
function readyTarget(
  target: MeetingTranscriptionTarget,
  engine: TranscriptionEngine,
):
  | { ok: true; target: ReadyTarget }
  | { ok: false; outcome: TargetedTranscriptionOutcome } {
  if (
    target.existingTranscript &&
    transcriptBlocksSpeechToText(target.existingTranscript, engine)
  ) {
    return {
      ok: false,
      outcome: {
        status: "succeeded",
        summary: {
          outcome: "already_transcribed",
          transcript: target.existingTranscript.origin,
        },
      },
    };
  }
  if (!target.recording) {
    return {
      ok: false,
      outcome: failed(
        target.hasUnsupportedRecording
          ? "This recording isn't hosted on YouTube, so the caption and transcription pipeline can't process it."
          : "No recording of this meeting was found.",
        "recording",
      ),
    };
  }
  return { ok: true, target: { ...target, recording: target.recording } };
}

/**
 * Chooses and queues the worker's Archive or YouTube audio after a fresh check.
 * @param deps The database, fetch and clock.
 * @param recording The meeting's video artifact.
 * @param check The fresh Archive lookup.
 * @param jobRunId The durable job run carrying the request.
 * @param now The current time.
 * @returns The queued outcome or a readable failure.
 */
async function workerOutcome(
  deps: TargetedTranscriptionDeps,
  recording: MeetingTranscriptionRecording,
  check: CaptionCheckTable,
  jobRunId: string,
  now: Date,
): Promise<TargetedTranscriptionOutcome> {
  if (check.outcome === "failed") {
    return failed(
      "Couldn't check whether the Internet Archive has this recording. Try again.",
      "captions",
    );
  }
  if (!check.archive_item || !check.audio_file) {
    const youtube: EngineAudio = { audioSource: "youtube" };
    return await startEngine(deps, recording, youtube, jobRunId, now, "worker");
  }
  const audio = await readTargetAudio(deps.fetch, check);
  if (!audio.ok) return audio.failure;
  return await startEngine(
    deps,
    recording,
    audio.audio,
    jobRunId,
    now,
    "worker",
  );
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
  const ready = readyTarget(target, engine);
  if (!ready.ok) return ready.outcome;
  const recording = ready.target.recording;
  const existing = existingJobOutcome(recording, jobRunId);
  if (existing) return existing;
  const checked = await checkTargetCaptions(deps, recording, meetingId, now);
  if (!checked.ok) return checked.failure;
  if (engine === "worker") {
    return await workerOutcome(deps, recording, checked.check, jobRunId, now);
  }
  if (checked.check.outcome === "captions") {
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
