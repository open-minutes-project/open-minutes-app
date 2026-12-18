-- job run tracking
-- Every piece of background work gets a job_run row (issue #144, part 2):
-- the transcript scan's recording matching, DistrictView rematch and caption
-- lookups; the link check's Wayback lookups; each import's alerts and
-- notices; and one row per backfill, with its chunk imports as children.
--
-- parent_id links child work to the run it belongs to. heartbeat_at is the
-- work's last report and deadline_at when the next one is due: an active run
-- past its deadline has gone quiet (a dead isolate, an expired worker lease)
-- and shows as stuck. A null deadline means the run is waiting on purpose,
-- such as for a transcription worker. cancel_requested_at asks running work
-- to stop at its next check. log keeps a capped list of what happened.
--
-- SQLite can't change a CHECK, so the table is rebuilt, as in
-- 20261217235604_job_run_cancelled.sql.
PRAGMA defer_foreign_keys = on;

CREATE TABLE job_run_new (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'job_run_[0-7]*'),
  -- 'import': one source import. 'transcript_scan': the periodic caption and
  -- Whisper pass. 'link_check': link health and Archive lookups.
  -- 'transcription': one recording's transcription, targeted (issue #117) or
  -- started by a scan. The rest are parts of other work, or a backfill.
  kind TEXT NOT NULL CHECK (
    kind IN (
      'import',
      'transcript_scan',
      'link_check',
      'transcription',
      'recording_match',
      'districtview_match',
      'caption_lookup',
      'wayback',
      'notices',
      'alerts',
      'backfill'
    )
  ),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (
    status IN (
      'queued',
      'running',
      'paused',
      'succeeded',
      'partial',
      'failed',
      'cancelled'
    )
  ),
  trigger TEXT NOT NULL CHECK (trigger IN ('schedule', 'manual')),
  -- A source ID for an import, alert or backfill, a meeting ID for a
  -- targeted transcription.
  target_id TEXT,
  -- The admin who asked for a manual run.
  requested_by TEXT REFERENCES auth_user (id),
  -- The import_run detail row, when this job is an import.
  import_run_id TEXT REFERENCES import_run (id),
  -- The run this one is part of, such as a scan's caption lookup.
  parent_id TEXT REFERENCES job_run (id),
  -- Stable key for one kind/target. Only active runs are unique.
  dedup_key TEXT NOT NULL CHECK (dedup_key <> ''),
  -- JSON object with the aggregate outcome.
  summary TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(summary) AND json_type(summary) = 'object'
  ),
  -- A readable failure or partial-run reason.
  error TEXT,
  -- JSON array of { at, level, message }, the newest 200.
  log TEXT NOT NULL DEFAULT '[]' CHECK (
    json_valid(log) AND json_type(log) = 'array'
  ),
  queued_at TEXT NOT NULL,
  started_at TEXT,
  heartbeat_at TEXT,
  deadline_at TEXT,
  cancel_requested_at TEXT,
  finished_at TEXT,
  CHECK (trigger <> 'manual' OR requested_by IS NOT NULL),
  CHECK (status <> 'queued' OR started_at IS NULL),
  CHECK (status <> 'running' OR started_at IS NOT NULL),
  -- Only a backfill waits between chunks while an admin has it paused.
  CHECK (status <> 'paused' OR kind = 'backfill'),
  CHECK (parent_id IS NULL OR parent_id <> id)
) STRICT;

INSERT INTO job_run_new (
  id, kind, status, trigger, target_id, requested_by, import_run_id,
  dedup_key, summary, error, queued_at, started_at, heartbeat_at, deadline_at,
  finished_at
)
SELECT
  id, kind, status, trigger, target_id, requested_by, import_run_id,
  dedup_key, summary, error, queued_at, started_at, started_at,
  -- Active runs from before this migration get an hour from their last
  -- known activity, so one that has already died shows as stuck.
  CASE
    WHEN status IN ('queued', 'running') THEN strftime(
      '%Y-%m-%dT%H:%M:%fZ', coalesce(started_at, queued_at), '+1 hour'
    )
  END,
  finished_at
FROM job_run;

DROP TABLE job_run;

ALTER TABLE job_run_new RENAME TO job_run;

-- At most one queued or running run per deduplication key. Once a run reaches
-- a terminal status, the key can be used again.
CREATE UNIQUE INDEX job_run_active_dedup ON job_run (dedup_key) WHERE status IN ('queued', 'running');

CREATE INDEX job_run_kind ON job_run (kind);

CREATE INDEX job_run_status ON job_run (status);

CREATE INDEX job_run_queued_at ON job_run (queued_at);

CREATE INDEX job_run_requested_by ON job_run (requested_by);

CREATE INDEX job_run_import_run ON job_run (import_run_id);

-- The Activity page filters by target, such as one source's runs.
CREATE INDEX job_run_target ON job_run (target_id);

-- A run's detail page lists its children.
CREATE INDEX job_run_parent ON job_run (parent_id);

-- Stuck runs: active ones past their deadline.
CREATE INDEX job_run_active_deadline ON job_run (deadline_at) WHERE status IN ('queued', 'running');

PRAGMA defer_foreign_keys = off;
