/**
 * Kysely table types for transcripts (migrations 0012 and 0013). Part of `schema.ts`,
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

/** One recording sent to Whisper (migration 0013). */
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
