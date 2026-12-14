-- transcription job run
-- Link a targeted transcription's recording-level job to its durable job run
-- so Workflow and transcription-worker results finish the same request
-- (issue #117).
ALTER TABLE transcription_job ADD COLUMN job_run_id TEXT REFERENCES job_run (id);

CREATE INDEX transcription_job_job_run ON transcription_job (job_run_id);
