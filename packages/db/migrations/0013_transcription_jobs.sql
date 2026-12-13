-- Speech-to-text (issue #37). One row per recording sent to Workers AI
-- Whisper. Audio minutes are reserved when a job starts, so the daily and
-- monthly budget can be checked before the next one.
CREATE TABLE transcription_job (
  -- The YouTube video whose Internet Archive audio is transcribed.
  youtube_id TEXT PRIMARY KEY NOT NULL,
  -- The Workflow instance running it.
  workflow_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'done', 'failed')),
  archive_item TEXT NOT NULL,
  audio_file TEXT NOT NULL,
  -- Length of the audio, which is what Whisper is billed on.
  audio_seconds INTEGER NOT NULL CHECK (audio_seconds >= 0),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  error TEXT
) STRICT;

CREATE INDEX transcription_job_started ON transcription_job (started_at);
