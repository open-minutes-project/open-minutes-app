-- transcription audio sources
-- Transcription workers can now fetch a public YouTube video directly when
-- the Internet Archive has no MP3. Existing jobs are Archive jobs. Archive
-- jobs still name both Archive fields; YouTube jobs name neither.

CREATE TABLE transcription_job_new (
  youtube_id TEXT PRIMARY KEY NOT NULL,
  workflow_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('queued', 'running', 'done', 'failed')
  ),
  engine TEXT NOT NULL DEFAULT 'workers-ai',
  audio_source TEXT NOT NULL DEFAULT 'archive' CHECK (
    audio_source IN ('archive', 'youtube')
  ),
  model TEXT,
  archive_item TEXT,
  audio_file TEXT,
  audio_seconds INTEGER NOT NULL CHECK (audio_seconds >= 0),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  error TEXT,
  worker_id TEXT,
  lease_until TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  job_run_id TEXT REFERENCES job_run (id),
  CHECK (
    (audio_source = 'archive' AND archive_item IS NOT NULL AND audio_file IS NOT NULL)
    OR (audio_source = 'youtube' AND archive_item IS NULL AND audio_file IS NULL)
  )
) STRICT;

INSERT INTO transcription_job_new (
  youtube_id, workflow_id, status, engine, audio_source, model, archive_item,
  audio_file, audio_seconds, started_at, finished_at, error, worker_id,
  lease_until, attempts, job_run_id
)
SELECT
  youtube_id, workflow_id, status, engine, 'archive', model, archive_item,
  audio_file, audio_seconds, started_at, finished_at, error, worker_id,
  lease_until, attempts, job_run_id
FROM transcription_job;

DROP TABLE transcription_job;
ALTER TABLE transcription_job_new RENAME TO transcription_job;
CREATE INDEX transcription_job_started ON transcription_job (started_at);
CREATE INDEX transcription_job_queue ON transcription_job (engine, status);
CREATE INDEX transcription_job_job_run ON transcription_job (job_run_id);
