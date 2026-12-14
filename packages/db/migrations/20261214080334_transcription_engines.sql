-- Pluggable transcription engines. A job now names the engine that runs it
-- (Workers AI Whisper, Cohere's API, or a transcription worker an admin runs
-- on their own computer) and the model that made the text. Worker jobs wait
-- as `queued` until a worker claims them, and a claim is a lease: a worker
-- that disappears gives the job back when its lease runs out.

CREATE TABLE transcription_job_new (
  youtube_id TEXT PRIMARY KEY NOT NULL,
  -- The Workflow instance running it; empty for worker jobs.
  workflow_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('queued', 'running', 'done', 'failed')
  ),
  -- `workers-ai`, `cohere-api` or `worker` (see transcription.ts).
  engine TEXT NOT NULL DEFAULT 'workers-ai',
  -- The model that made the transcript, once known.
  model TEXT,
  archive_item TEXT NOT NULL,
  audio_file TEXT NOT NULL,
  audio_seconds INTEGER NOT NULL CHECK (audio_seconds >= 0),
  -- When it was queued or started; the budget counts from this.
  started_at TEXT NOT NULL,
  finished_at TEXT,
  error TEXT,
  -- The worker holding it, and until when.
  worker_id TEXT,
  lease_until TEXT,
  -- Claims so far, so a job that keeps failing on workers stops.
  attempts INTEGER NOT NULL DEFAULT 0
) STRICT;

INSERT INTO transcription_job_new (
  youtube_id, workflow_id, status, engine, model, archive_item, audio_file,
  audio_seconds, started_at, finished_at, error
)
SELECT
  youtube_id, workflow_id, status, 'workers-ai',
  CASE WHEN status = 'done' THEN '@cf/openai/whisper-large-v3-turbo' END,
  archive_item, audio_file, audio_seconds, started_at, finished_at, error
FROM transcription_job;

DROP TABLE transcription_job;
ALTER TABLE transcription_job_new RENAME TO transcription_job;
CREATE INDEX transcription_job_started ON transcription_job (started_at);
CREATE INDEX transcription_job_queue ON transcription_job (engine, status);

-- The model that made a machine transcript's latest version; null for
-- caption files.
ALTER TABLE transcript ADD COLUMN model TEXT;

UPDATE transcript SET model = (
  SELECT json_extract(a.extras, '$.model') FROM artifact a
  WHERE a.id = transcript.artifact_id AND a.origin = 'machine'
);

-- Computers an admin lets claim transcription jobs. Only a hash of each
-- token is kept; the token is shown once, when it's made.
CREATE TABLE transcription_worker (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  -- SHA-256 of the token, lowercase hex.
  token_hash TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT,
  revoked_at TEXT
) STRICT;
