-- Meetings an account saved, and moments in their transcripts (#334). Private
-- to the account. The meeting and transcript aren't foreign keys, so a saved
-- item outlives them and its page can say that it's gone. It holds no words
-- or names from the transcript, and, like favorites, no date and no rowid,
-- which would keep the order things were saved in.
CREATE TABLE saved_item (
  user_id TEXT NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
  meeting_id TEXT NOT NULL,
  -- The transcript's artifact, or empty for the meeting itself. It's part of
  -- the key, where NULLs would count as different.
  artifact_id TEXT NOT NULL DEFAULT '',
  -- Where the paragraph starts in the recording; 0 for the meeting itself.
  start_ms INTEGER NOT NULL DEFAULT 0 CHECK (start_ms >= 0),
  PRIMARY KEY (user_id, meeting_id, artifact_id, start_ms),
  CHECK (artifact_id <> '' OR start_ms = 0)
) STRICT, WITHOUT ROWID;
