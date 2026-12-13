/**
 * Kysely table types for transcripts (migrations 0012, 0016 and 0017). Part of `schema.ts`,
 * split for length.
 */
import type { Generated } from "kysely";

/** The parsed lines of a transcript artifact's latest version. */
export interface TranscriptTable {
  artifact_id: string;
  artifact_version_id: string;
  /** JSON array of `[startMs, text]`; see `TranscriptSegment`. */
  segments: string;
  updated_at: Generated<string>;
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

export type TranscriptionJobStatus = "running" | "done" | "failed";

/** One recording sent to Whisper (migration 0016). */
export interface TranscriptionJobTable {
  youtube_id: string;
  workflow_id: string;
  status: TranscriptionJobStatus;
  archive_item: string;
  audio_file: string;
  audio_seconds: number;
  started_at: string;
  finished_at: string | null;
  error: string | null;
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
