/**
 * Kysely table types for transcripts (migrations 0012, 0016, 0017,
 * 20261214080334, 20261215004857 and 20261228062628). Part of `schema.ts`, split for length.
 */
import type { Generated } from "kysely";

/** The parsed lines of a transcript artifact's latest version. */
export interface TranscriptTable {
  artifact_id: string;
  artifact_version_id: string;
  /**
   * JSON array of `[startMs, text]`, or `[startMs, text, speaker]` when a
   * diarizer numbered the speakers; see `TranscriptSegment`.
   */
  segments: string;
  updated_at: Generated<string>;
  /** The model that made a machine transcript; null for caption files. */
  model: Generated<string | null>;
}

/** What a person said about a numbered speaker. */
export type SpeakerKind = "named" | "commenter" | "unnamed";

/**
 * Who a transcript's numbered speaker is, as a person confirmed it. Only
 * officials and staff have a name.
 */
export interface TranscriptSpeakerTable {
  artifact_version_id: string;
  speaker: number;
  kind: SpeakerKind;
  person_id: string | null;
  name: string | null;
  role: string | null;
  confirmed_at: string;
}

/** Someone an agenda or minutes name with an official title (ADR 0021). */
export interface DocumentOfficialTable {
  artifact_id: string;
  name: string;
  title: string;
  /** 1 when the document says they ran the meeting. */
  presided: Generated<number>;
}

export type CaptionCheckOutcome =
  | "captions"
  | "no_captions"
  | "not_archived"
  | "failed";

/** The last Internet Archive lookup for one YouTube video. */
export interface CaptionCheckTable {
  youtube_id: string;
  checked_at: string;
  outcome: CaptionCheckOutcome;
  archive_item: string | null;
  audio_file: string | null;
}

export type TranscriptionJobStatus = "queued" | "running" | "done" | "failed";

/**
 * What turns audio into text: Whisper on Workers AI, Cohere's API, or a
 * transcription worker an admin runs on their own computer.
 */
export type TranscriptionEngine = "workers-ai" | "cohere-api" | "worker";

/** Where a transcription worker downloads the audio for a job. */
export type TranscriptionAudioSource = "archive" | "youtube";

/** One recording sent for transcription. */
export interface TranscriptionJobTable {
  youtube_id: string;
  workflow_id: string;
  status: TranscriptionJobStatus;
  engine: Generated<TranscriptionEngine>;
  audio_source: Generated<TranscriptionAudioSource>;
  model: Generated<string | null>;
  archive_item: string | null;
  audio_file: string | null;
  audio_seconds: number;
  started_at: string;
  finished_at: string | null;
  error: string | null;
  worker_id: Generated<string | null>;
  lease_until: Generated<string | null>;
  attempts: Generated<number>;
  /** The targeted transcription job run this recording belongs to. */
  job_run_id: Generated<string | null>;
}

/** A computer allowed to claim transcription jobs (migration 20261214080334). */
export interface TranscriptionWorkerTable {
  id: string;
  name: string;
  token_hash: string;
  created_by: string | null;
  created_at: string;
  last_seen_at: string | null;
  revoked_at: string | null;
}

export type BackfillTranscript = "pending" | "imported" | "none";

/** One video from a recording backfill (migration 0017). */
export interface VideoBackfillTable {
  youtube_id: string;
  dataset: string;
  jurisdiction_id: string;
  title: string;
  published_at: string;
  meeting_date: string | null;
  meeting_id: string | null;
  unmatched_reason: string | null;
  transcript: Generated<BackfillTranscript>;
  checked_at: string;
}
