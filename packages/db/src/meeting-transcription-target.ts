/**
 * Loads a meeting's recording, transcript and current job facts for targeted
 * transcription (issue #117).
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type {
  CaptionCheckOutcome,
  TranscriptionEngine,
  TranscriptionJobStatus,
  TranscriptOrigin,
} from "./schema.ts";
import {
  transcriptStatus,
  type TranscriptStatus,
} from "./transcript-status.ts";
import { parseTypeId } from "./typeid.ts";

/** A meeting's existing transcript, when it has one. */
export interface ExistingMeetingTranscript {
  id: string;
  origin: TranscriptOrigin;
  model: string | null;
  title: string | null;
}

/** The recording-side state attached to a meeting's video artifact. */
export interface MeetingTranscriptionRecording {
  artifactId: string;
  youtubeId: string;
  sequence: number;
  captionCheck: {
    outcome: CaptionCheckOutcome;
    checkedAt: string;
    archiveItem: string | null;
    audioFile: string | null;
  } | null;
  transcriptionJob: {
    status: TranscriptionJobStatus;
    engine: TranscriptionEngine;
    error: string | null;
    jobRunId: string | null;
  } | null;
}

/** The meeting and recording facts needed by the API and ingest Worker. */
export interface MeetingTranscriptionTarget {
  meeting: {
    id: string;
    title: string;
    startAt: string;
    timeZone: string;
  };
  transcriptStatus: TranscriptStatus;
  existingTranscript: ExistingMeetingTranscript | null;
  recording: MeetingTranscriptionRecording | null;
  /** It has a video or audio record, but not a YouTube video the pipeline can use. */
  hasUnsupportedRecording: boolean;
}

/**
 * Picks the most authoritative transcript when a meeting has several.
 * @param transcripts The meeting's transcript artifacts.
 * @returns The official, caption, or first machine transcript, if any.
 */
function bestTranscript(
  transcripts: readonly ExistingMeetingTranscript[],
): ExistingMeetingTranscript | null {
  const rank = (transcript: ExistingMeetingTranscript): number => {
    if (transcript.origin === "official") return 0;
    if (transcript.origin === "machine" && transcript.model !== null) return 1;
    if (transcript.origin === "platform_captions") return 2;
    return 3;
  };
  return transcripts.toSorted((a, b) => rank(a) - rank(b))[0] ?? null;
}

/**
 * Whether an existing transcript should stop speech-to-text. A transcription
 * worker can add speech recognition over automatic captions, whether they came
 * from a platform or the Archive. Official and model-produced transcripts
 * still block every engine; cloud engines also stay captions-first.
 * @param transcript The meeting's transcript, if any.
 * @param engine The selected transcription engine.
 * @returns True when a new speech-to-text job should not be started.
 */
export function transcriptBlocksSpeechToText(
  transcript: ExistingMeetingTranscript | null,
  engine: TranscriptionEngine,
): boolean {
  if (!transcript) return false;
  const isCaptions =
    transcript.origin === "platform_captions" ||
    (transcript.origin === "machine" && transcript.model === null);
  return !isCaptions || engine !== "worker";
}

/**
 * Loads the meeting row and its computed transcript status.
 * @param db The database.
 * @param meetingId A meeting TypeID.
 * @returns The meeting facts, or undefined when it doesn't exist.
 */
async function loadMeeting(
  db: Db,
  meetingId: string,
): Promise<
  | (MeetingTranscriptionTarget["meeting"] & {
      transcriptStatus: TranscriptStatus;
    })
  | undefined
> {
  return await db
    .selectFrom("meeting as m")
    .select([
      "m.id",
      "m.title",
      "m.start_at as startAt",
      "m.time_zone as timeZone",
      transcriptStatus(new Date().toISOString()).as("transcriptStatus"),
    ])
    .where("m.id", "=", meetingId)
    .executeTakeFirst();
}

/**
 * Loads a meeting's transcript artifacts.
 * @param db The database.
 * @param meetingId The meeting.
 * @returns The transcripts.
 */
async function loadMeetingTranscripts(
  db: Db,
  meetingId: string,
): Promise<ExistingMeetingTranscript[]> {
  const rows = await db
    .selectFrom("artifact as a")
    .leftJoin("transcript as t", "t.artifact_id", "a.id")
    .select(["a.id", "a.origin", "a.title", "t.model"])
    .where("a.meeting_id", "=", meetingId)
    .where("a.type", "=", "transcript")
    .orderBy("a.sequence")
    .orderBy("a.id")
    .execute();
  return rows.map((transcript) => ({
    id: transcript.id,
    origin: transcript.origin ?? "machine",
    model: transcript.model,
    title: transcript.title,
  }));
}

/** A joined recording row, before shaping. */
type RecordingRow = {
  artifactId: string;
  youtubeId: string | null;
  sequence: number;
  checkOutcome: CaptionCheckOutcome | null;
  checkedAt: string | null;
  archiveItem: string | null;
  audioFile: string | null;
  jobStatus: TranscriptionJobStatus | null;
  jobEngine: TranscriptionEngine | null;
  jobError: string | null;
  jobRunId: string | null;
};

/**
 * Shapes a joined recording row for API and Worker use.
 * @param row The joined row.
 * @returns The recording state, or undefined without a YouTube ID.
 */
function toMeetingRecording(
  row: RecordingRow,
): MeetingTranscriptionRecording | undefined {
  if (!row.youtubeId) return undefined;
  return {
    artifactId: row.artifactId,
    youtubeId: row.youtubeId,
    sequence: row.sequence,
    captionCheck:
      row.checkOutcome && row.checkedAt
        ? {
            outcome: row.checkOutcome,
            checkedAt: row.checkedAt,
            archiveItem: row.archiveItem,
            audioFile: row.audioFile,
          }
        : null,
    transcriptionJob:
      row.jobStatus && row.jobEngine
        ? {
            status: row.jobStatus,
            engine: row.jobEngine,
            error: row.jobError,
            jobRunId: row.jobRunId,
          }
        : null,
  };
}

/**
 * Finds the first YouTube video artifact for a meeting.
 * @param db The database.
 * @param meetingId The meeting.
 * @returns The recording state, or undefined when there is no YouTube video.
 */
async function loadMeetingRecording(
  db: Db,
  meetingId: string,
): Promise<MeetingTranscriptionRecording | undefined> {
  const youtubeId = sql<string | null>`json_extract(a.extras, '$.youtubeId')`;
  const recording = await db
    .selectFrom("artifact as a")
    .leftJoin("caption_check as c", (join) =>
      join.on("c.youtube_id", "=", youtubeId),
    )
    .leftJoin("transcription_job as j", (join) =>
      join.on("j.youtube_id", "=", youtubeId),
    )
    .select([
      "a.id as artifactId",
      youtubeId.as("youtubeId"),
      "a.sequence",
      "c.outcome as checkOutcome",
      "c.checked_at as checkedAt",
      "c.archive_item as archiveItem",
      "c.audio_file as audioFile",
      "j.status as jobStatus",
      "j.engine as jobEngine",
      "j.error as jobError",
      "j.job_run_id as jobRunId",
    ])
    .where("a.meeting_id", "=", meetingId)
    .where("a.type", "=", "video")
    .where(youtubeId, "is not", null)
    .orderBy("a.sequence")
    .orderBy("a.id")
    .limit(1)
    .executeTakeFirst();
  return recording ? toMeetingRecording(recording) : undefined;
}

/**
 * Loads a meeting's recording, transcript and current job facts without its
 * latest request. The ingest Worker uses this when it runs the request.
 * @param db The database.
 * @param meetingId A meeting TypeID.
 * @returns The target, or undefined if the meeting doesn't exist.
 */
export async function getMeetingTranscriptionTarget(
  db: Db,
  meetingId: string,
): Promise<MeetingTranscriptionTarget | undefined> {
  if (!parseTypeId(meetingId, "meeting")) return undefined;
  const meeting = await loadMeeting(db, meetingId);
  if (!meeting) return undefined;
  const [transcripts, video, recordingArtifacts] = await Promise.all([
    loadMeetingTranscripts(db, meetingId),
    loadMeetingRecording(db, meetingId),
    db
      .selectFrom("artifact")
      .select("id")
      .where("meeting_id", "=", meetingId)
      .where("type", "in", ["video", "audio"])
      .limit(1)
      .executeTakeFirst(),
  ]);
  return {
    meeting: {
      id: meeting.id,
      title: meeting.title,
      startAt: meeting.startAt,
      timeZone: meeting.timeZone,
    },
    transcriptStatus: meeting.transcriptStatus,
    existingTranscript: bestTranscript(transcripts),
    recording: video ?? null,
    hasUnsupportedRecording: !video && Boolean(recordingArtifacts),
  };
}
