/**
 * Targeted transcription eligibility and the meeting Admin section's latest
 * request state (issue #117).
 */
import type { Db } from "./index.ts";
import { getJobRun } from "./job-run-queries.ts";
import { ACTIVE_JOB_STATUSES, type JobRun } from "./job-run-types.ts";
import {
  getMeetingTranscriptionTarget,
  transcriptBlocksSpeechToText,
  type MeetingTranscriptionRecording,
  type MeetingTranscriptionTarget,
} from "./meeting-transcription-target.ts";
import type {
  TranscriptionAudioSource,
  TranscriptionEngine,
} from "./schema.ts";
import {
  listTranscribedRecordings,
  redoKind,
  type RedoKind,
} from "./speaker-label-redo.ts";
import { getTranscriptionEngine } from "./transcription-admin.ts";
import { hasTranscriptionWorker } from "./transcription-workers.ts";

export * from "./meeting-transcription-target.ts";

/** Everything the meeting Admin section shows for a targeted transcription. */
export interface MeetingTranscriptionState extends MeetingTranscriptionTarget {
  meetingId: string;
  latestRequest: JobRun | null;
  eligible: boolean;
  unavailableReason: string | null;
  /** The source a new worker job will use when the Archive checks are known. */
  plannedAudioSource: TranscriptionAudioSource | null;
  /**
   * What a worker making its machine transcript again would do, or null when
   * that isn't possible now. Separate from `eligible`, because a redo replaces
   * the text.
   */
  redo: RedoKind | null;
}

/**
 * Whether a recording's last known Archive check left usable audio.
 * @param recording The meeting's video recording state.
 * @param engine The engine new jobs will use.
 * @returns The reason it can't be attempted, or null if it can.
 */
function audioUnavailableReason(
  recording: MeetingTranscriptionRecording,
  engine: TranscriptionEngine,
): string | null {
  if (engine === "worker") return null;
  const check = recording.captionCheck;
  if (!check) return null;
  if (check.outcome === "not_archived") {
    return "No Internet Archive copy of this recording was found. Choose a transcription worker to fetch its public YouTube audio directly.";
  }
  if (
    check.outcome === "no_captions" &&
    (!check.archiveItem || !check.audioFile)
  ) {
    return "The Internet Archive has this recording, but no usable audio file was found. Choose a transcription worker to fetch its public YouTube audio directly.";
  }
  return null;
}

/**
 * Names the audio source a known successful Archive check leaves for a new
 * transcription. An unchecked or failed lookup may still find Archive audio.
 * @param recording The meeting's video recording state.
 * @param engine The engine new jobs will use.
 * @returns The planned source, or null while it is unknown.
 */
function plannedAudioSource(
  recording: MeetingTranscriptionRecording | null,
  engine: TranscriptionEngine,
): TranscriptionAudioSource | null {
  const check = recording?.captionCheck;
  if (!check || check.outcome === "failed") return null;
  if (engine === "worker" && (!check.archiveItem || !check.audioFile)) {
    return "youtube";
  }
  return "archive";
}

/**
 * Explains why a meeting can't accept a new targeted transcription request.
 * @param target The meeting and recording facts.
 * @param latestRequest Its newest targeted request, if any.
 * @param engine The engine new jobs will use.
 * @returns The reason, or null when a request is allowed.
 */
function requestBlockedReason(
  target: MeetingTranscriptionTarget,
  latestRequest: JobRun | null,
  engine: TranscriptionEngine,
): string | null {
  if (transcriptBlocksSpeechToText(target.existingTranscript, engine)) {
    return "This meeting already has a transcript.";
  }
  if (!target.recording) {
    return target.hasUnsupportedRecording
      ? "This recording isn't hosted on YouTube, so the caption and transcription pipeline can't process it."
      : "No recording of this meeting was found.";
  }
  if (latestRequest && ACTIVE_JOB_STATUSES.includes(latestRequest.status)) {
    return "A transcription is already queued or running for this meeting.";
  }
  const job = target.recording.transcriptionJob;
  if (job?.status === "queued" || job?.status === "running") {
    return "This recording is already being transcribed or waiting for a transcription worker.";
  }
  if (
    latestRequest?.status === "failed" ||
    latestRequest?.status === "partial"
  ) {
    return null;
  }
  return audioUnavailableReason(target.recording, engine);
}

/**
 * Loads the meeting Admin section's transcript state and latest targeted
 * request, including whether a new request is allowed.
 * @param db The database.
 * @param meetingId A meeting TypeID.
 * @returns The state, or undefined if the meeting doesn't exist.
 */
export async function getMeetingTranscriptionState(
  db: Db,
  meetingId: string,
): Promise<MeetingTranscriptionState | undefined> {
  const target = await getMeetingTranscriptionTarget(db, meetingId);
  if (!target) return undefined;
  const [engine, transcribed, workerReady, latestRow] = await Promise.all([
    getTranscriptionEngine(db),
    listTranscribedRecordings(db, { meetingId }),
    hasTranscriptionWorker(db),
    db
      .selectFrom("job_run")
      .select("id")
      .where("kind", "=", "transcription")
      .where("target_id", "=", meetingId)
      .orderBy("queued_at", "desc")
      .orderBy("id", "desc")
      .limit(1)
      .executeTakeFirst(),
  ]);
  const latestRequest = latestRow
    ? ((await getJobRun(db, latestRow.id)) ?? null)
    : null;
  const unavailableReason = requestBlockedReason(target, latestRequest, engine);
  return {
    ...target,
    meetingId,
    latestRequest,
    eligible: unavailableReason === null,
    unavailableReason,
    plannedAudioSource:
      unavailableReason === null
        ? plannedAudioSource(target.recording, engine)
        : null,
    redo: workerReady ? redoKind(transcribed) : null,
  };
}
