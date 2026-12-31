/**
 * Kysely table types for meetings, agenda items, matters and artifacts
 * (migration 0004). Part of `schema.ts`, split for length.
 */
import type { Generated } from "kysely";

export type MeetingStatus = "scheduled" | "held" | "cancelled" | "rescheduled";

/** One convening of one or more bodies. */
export interface MeetingTable {
  id: string;
  title: string;
  status: Generated<MeetingStatus>;
  rescheduled_to_id: string | null;
  /** UTC ISO 8601, ending in `Z`. */
  start_at: string;
  /** 1 when only the date is known; `start_at` is then local midnight. */
  start_time_unknown: Generated<number>;
  end_at: string | null;
  /** IANA time zone, such as `America/Los_Angeles`. */
  time_zone: string;
  location: string | null;
  /** 1 for an executive (closed) session. */
  closed: Generated<number>;
  url: string | null;
  extras: Generated<string>;
  /** The source that owns this record (ADR 0006); null if hand-entered. */
  source_id: Generated<string | null>;
  last_import_run_id: Generated<string | null>;
  last_raw_payload_id: Generated<string | null>;
  /** The latest ref to read this meeting with; matching uses identifiers. */
  source_ref: Generated<string | null>;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

/** A body convened by a meeting. Position 0 is the convening body. */
export interface MeetingBodyTable {
  meeting_id: string;
  body_id: string;
  position: Generated<number>;
}

/** What an agenda cites for closing a session, in its own words. */
export interface MeetingClosedAuthorityTable {
  id: Generated<number>;
  meeting_id: string;
  cited_text: string;
}

export type MatterClassification =
  | "ordinance"
  | "resolution"
  | "land_use"
  | "contract"
  | "other";

/** A subject that comes before bodies across meetings. */
export interface MatterTable {
  id: string;
  title: string;
  classification: MatterClassification | null;
  description: string | null;
  extras: Generated<string>;
  source_id: Generated<string | null>;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

/** One entry on one meeting's agenda; sections are entries too. */
export interface AgendaItemTable {
  id: string;
  meeting_id: string;
  parent_id: string | null;
  body_id: string | null;
  matter_id: string | null;
  position: number;
  /** The agenda's own label, such as `"VI.C.2"`. */
  number: string | null;
  title: string;
  description: string | null;
  extras: Generated<string>;
  /**
   * The transcript `transcript_start_ms` points into. Set only from a
   * source's own timestamp or a verified annotation, never estimated.
   */
  transcript_artifact_id: Generated<string | null>;
  /** Where the item's discussion starts in that transcript, in ms. */
  transcript_start_ms: Generated<number | null>;
  /** The source that owns this record (ADR 0006); null if hand-entered. */
  source_id: Generated<string | null>;
  last_import_run_id: Generated<string | null>;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

export type ArtifactType =
  | "agenda"
  | "packet"
  | "minutes"
  | "attachment"
  | "video"
  | "audio"
  | "transcript";

export type TranscriptOrigin = "official" | "platform_captions" | "machine";

/** One published record of a meeting. */
export interface ArtifactTable {
  id: string;
  meeting_id: string;
  agenda_item_id: string | null;
  body_id: string | null;
  type: ArtifactType;
  title: string | null;
  sequence: Generated<number>;
  /** Transcripts only. */
  origin: TranscriptOrigin | null;
  extras: Generated<string>;
  /** The source that owns this record (ADR 0006); null if hand-entered. */
  source_id: Generated<string | null>;
  last_import_run_id: Generated<string | null>;
  /** When the import last downloaded its document to compare hashes. */
  content_checked_at: Generated<string | null>;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

export type MinutesStage = "draft" | "approved";

/** One retrieved state of an artifact. Append-only. */
export interface ArtifactVersionTable {
  id: string;
  artifact_id: string;
  source_url: string;
  retrieved_at: string;
  media_type: string | null;
  byte_size: number | null;
  /** SHA-256, lowercase hex. */
  content_hash: string | null;
  /** Unused since ADR 0013 (no copies kept); was the copy's key in the retired documents bucket. */
  r2_key: string | null;
  /** Minutes only. */
  stage: MinutesStage | null;
  created_at: Generated<string>;
}

/** How a source or standard refers to a record. */
export interface ExternalIdentifierTable {
  scheme: string;
  value: string;
  record_id: string;
  created_at: Generated<string>;
}
