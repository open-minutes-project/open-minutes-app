-- job run cancelled
-- Admins can cancel a queued job from the Activity page (issue #144). A
-- cancelled run is terminal: the queue consumer skips it, and its
-- deduplication key is free again. SQLite can't change a CHECK, so the table
-- is rebuilt. transcription_job's references to it are checked at the end of
-- the migration, once the new table has its name.
PRAGMA defer_foreign_keys = on;

CREATE TABLE job_run_new (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'job_run_[0-7]*'),
  -- 'import': one source import. 'transcript_scan': the periodic caption and
  -- Whisper pass. 'link_check': link health and Archive lookups.
  -- 'transcription': a targeted transcription for one meeting (issue #117).
  kind TEXT NOT NULL CHECK (
    kind IN ('import', 'transcript_scan', 'link_check', 'transcription')
  ),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'running', 'succeeded', 'partial', 'failed', 'cancelled')
  ),
  trigger TEXT NOT NULL CHECK (trigger IN ('schedule', 'manual')),
  -- A source ID for an import, a meeting ID for a targeted transcription.
  target_id TEXT,
  -- The admin who asked for a manual run.
  requested_by TEXT REFERENCES auth_user (id),
  -- The import_run detail row, when this job is an import.
  import_run_id TEXT REFERENCES import_run (id),
  -- Stable key for one kind/target. Only active runs are unique.
  dedup_key TEXT NOT NULL CHECK (dedup_key <> ''),
  -- JSON object with the aggregate outcome.
  summary TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(summary) AND json_type(summary) = 'object'
  ),
  -- A readable failure or partial-run reason.
  error TEXT,
  queued_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT,
  CHECK (trigger <> 'manual' OR requested_by IS NOT NULL),
  CHECK (status <> 'queued' OR started_at IS NULL),
  CHECK (status <> 'running' OR started_at IS NOT NULL)
) STRICT;

INSERT INTO job_run_new (
  id, kind, status, trigger, target_id, requested_by, import_run_id,
  dedup_key, summary, error, queued_at, started_at, finished_at
)
SELECT
  id, kind, status, trigger, target_id, requested_by, import_run_id,
  dedup_key, summary, error, queued_at, started_at, finished_at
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

PRAGMA defer_foreign_keys = off;
