/**
 * Kysely table types for the import pipeline (migration 0006). Part of
 * `schema.ts`, split for length.
 */
import type { Generated } from "kysely";

/** One configured way of collecting data: a plugin plus its settings. */
export interface SourceTable {
  edit_version: Generated<number>;
  id: string;
  plugin_id: string;
  name: string;
  /** JSON, validated against the plugin's configSchema before each run. */
  config: Generated<string>;
  enabled: Generated<number>;
  lookback_days: Generated<number>;
  lookahead_days: Generated<number>;
  /** Never list before this date (`YYYY-MM-DD`); also where the first run starts. */
  earliest_date: Generated<string | null>;
  /** Never list after this date (`YYYY-MM-DD`). */
  latest_date: Generated<string | null>;
  /** Alert after this many consecutive problem runs. */
  alert_after_runs: Generated<number>;
  /** Whether a run listing no meetings counts as a problem. */
  expects_meetings: Generated<number>;
  /** JSON array of `TitleRule`: route or skip meetings by title. */
  title_rules: Generated<string>;
  last_run_id: string | null;
  last_success_run_id: string | null;
  last_success_at: string | null;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

/** Maps a plugin's body identifier to a body in the app. */
export interface SourceBodyTable {
  source_id: string;
  scheme: string;
  value: string;
  body_id: string;
}

/** The plugin's key-value store for one source. */
export interface SourceCacheTable {
  source_id: string;
  key: string;
  value: string;
  expires_at: string | null;
}

export type ImportTrigger = "schedule" | "manual" | "replay";

export type ImportStatus = "running" | "succeeded" | "partial" | "failed";

/** One execution of a source. */
export interface ImportRunTable {
  id: string;
  source_id: string;
  trigger: ImportTrigger;
  replay_of_id: string | null;
  status: Generated<ImportStatus>;
  plugin_id: string;
  plugin_version: string;
  range_from: string | null;
  range_to: string | null;
  started_at: string;
  finished_at: string | null;
  meetings_listed: Generated<number>;
  meetings_created: Generated<number>;
  meetings_updated: Generated<number>;
  meetings_failed: Generated<number>;
  /** Meetings of bodies the source doesn't map. */
  meetings_skipped: Generated<number>;
  versions_added: Generated<number>;
  /** Documents written to R2 for the first time, and their bytes. */
  documents_stored: Generated<number>;
  bytes_stored: Generated<number>;
  /** JSON array of `{ ref?, message }`. */
  errors: Generated<string>;
  /** JSON array of the plugin's log lines. */
  log: Generated<string>;
  /** The backfill this run is a chunk of; null for routine runs. */
  backfill_id: Generated<string | null>;
}

/** Where a backfill is: still running, stopped by an admin, or over. */
export type BackfillStatus =
  | "active"
  | "paused"
  | "done"
  | "failed"
  | "cancelled";

/** A source's history, imported in chunks, newest first (issue #143). */
export interface SourceBackfillTable {
  id: string;
  source_id: string;
  range_from: string;
  range_to: string;
  /** The newest date not yet imported; before range_from when done. */
  cursor: string;
  chunk_days: Generated<number>;
  status: Generated<BackfillStatus>;
  /** Chunks in a row that failed to list. */
  failures: Generated<number>;
  chunks_done: Generated<number>;
  meetings_created: Generated<number>;
  meetings_updated: Generated<number>;
  meetings_failed: Generated<number>;
  last_run_id: string | null;
  last_error: string | null;
  requested_by: string | null;
  /** 1 for a weekly recheck the ingest Worker started. */
  recheck: Generated<number>;
  created_at: Generated<string>;
  updated_at: Generated<string>;
  finished_at: string | null;
}

/** An untouched response a plugin read; the body is in R2. */
export interface RawPayloadTable {
  id: string;
  import_run_id: string;
  url: string;
  media_type: string;
  status: number | null;
  byte_size: number;
  content_hash: string;
  r2_key: string;
  ref: string | null;
  created_at: Generated<string>;
}

export type SourceAlertKind = "failing" | "empty";

/** One ongoing problem with a source; emailed once, open until resolved. */
export interface SourceAlertTable {
  id: string;
  source_id: string;
  kind: SourceAlertKind;
  opened_run_id: string;
  opened_at: string;
  /** When the owner was emailed; null until a send succeeds. */
  notified_at: string | null;
  resolved_run_id: string | null;
  resolved_at: string | null;
}

export type PluginVersionStatus = "draft" | "active" | "retired";

/** Plugin code saved in the admin editor, run in a sandbox. */
export interface PluginVersionTable {
  id: string;
  plugin_id: string;
  /** The version the code declares. */
  version: string;
  /** One ES module whose default export is the plugin. */
  code: string;
  sha256: string;
  status: Generated<PluginVersionStatus>;
  note: string | null;
  /** JSON of the last test run. */
  test_report: string | null;
  created_by: string | null;
  created_at: Generated<string>;
  activated_at: string | null;
}

/** Where a body posts meeting recordings its platform doesn't link. */
export interface RecordingChannelTable {
  id: string;
  body_id: string;
  platform: "youtube";
  /** A YouTube channel's ID (`UC…`) or a playlist's (`PL…`). */
  channel_id: string;
  title_includes: string;
  lookback_days: Generated<number>;
  enabled: Generated<number>;
  last_checked_at: string | null;
  last_error: string | null;
  created_at: Generated<string>;
}

/** What a background job does. */
export type JobKind =
  | "import"
  | "transcript_scan"
  | "link_check"
  | "transcription"
  /** A transcript scan's look at each body's recording channel. */
  | "recording_match"
  /** A transcript scan's DistrictView recordings rematch. */
  | "districtview_match"
  /** A transcript scan's Internet Archive caption lookups. */
  | "caption_lookup"
  /** A link check's Wayback Machine lookups and save requests. */
  | "wayback"
  /** Subscriber notices sent after an import. */
  | "notices"
  /** A source's failure alert and its emails, after an import. */
  | "alerts"
  /** One source backfill (issue #143); its chunk imports are children. */
  | "backfill";

/** Where a job is in its lifecycle. */
export type JobStatus =
  | "queued"
  | "running"
  /** A backfill an admin paused between chunks. */
  | "paused"
  | "succeeded"
  | "partial"
  | "failed"
  /** An admin cancelled it before it started, or stopped it while it ran (issue #144). */
  | "cancelled";

/** Why a job was created. */
export type JobTrigger = "schedule" | "manual";

/** One execution of a scheduled or requested background job. */
export interface JobRunTable {
  id: string;
  kind: JobKind;
  status: Generated<JobStatus>;
  trigger: JobTrigger;
  target_id: string | null;
  requested_by: string | null;
  import_run_id: string | null;
  /** The run this one is part of. */
  parent_id: Generated<string | null>;
  dedup_key: string;
  /** JSON object with the aggregate outcome. */
  summary: Generated<string>;
  error: string | null;
  /** JSON array of JobLogLine, the newest 200. */
  log: Generated<string>;
  queued_at: string;
  started_at: string | null;
  /** The work's last report. */
  heartbeat_at: Generated<string | null>;
  /** When the next report is due; past it, an active run is stuck. */
  deadline_at: Generated<string | null>;
  /** When an admin asked running work to stop. */
  cancel_requested_at: Generated<string | null>;
  finished_at: string | null;
}
