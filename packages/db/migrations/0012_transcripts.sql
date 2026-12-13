-- Transcripts (issue #36). A transcript artifact's lines are parsed from its
-- caption file (kept in R2 with the version) and stored here, so the meeting's
-- transcript page and full-text search can use them.

-- The parsed lines of a transcript artifact's latest version.
CREATE TABLE transcript (
  artifact_id TEXT PRIMARY KEY NOT NULL REFERENCES artifact (id) ON DELETE CASCADE,
  -- The version the lines were parsed from.
  artifact_version_id TEXT NOT NULL REFERENCES artifact_version (id),
  -- JSON array of [start in milliseconds, text], in order.
  segments TEXT NOT NULL CHECK (
    json_valid(segments) AND json_type(segments) = 'array'
  ),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- When each YouTube video was last looked up on the Internet Archive, and
-- what was found. Videos without captions are checked again later, and #37
-- transcribes the audio file instead.
CREATE TABLE caption_check (
  youtube_id TEXT PRIMARY KEY NOT NULL,
  checked_at TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (
    outcome IN ('captions', 'no_captions', 'not_archived', 'failed')
  ),
  -- The Internet Archive item that mirrors the video.
  archive_item TEXT,
  -- The item's MP3, if it has one.
  audio_file TEXT
) STRICT;

-- A transcript's text is the body of its artifact's search entry, so searches
-- match what was said. Untitled artifacts have no search entry.
CREATE TRIGGER transcript_search_insert AFTER INSERT ON transcript
BEGIN
  DELETE FROM search_index
  WHERE rowid = (SELECT id FROM search_entry WHERE record_id = NEW.artifact_id);
  INSERT INTO search_index (rowid, title, body)
  SELECT
    e.id,
    a.title,
    (SELECT group_concat(j.value ->> 1, ' ') FROM json_each(NEW.segments) AS j)
  FROM search_entry AS e INNER JOIN artifact AS a ON a.id = e.record_id
  WHERE e.record_id = NEW.artifact_id;
END;

CREATE TRIGGER transcript_search_update AFTER UPDATE OF segments ON transcript
BEGIN
  DELETE FROM search_index
  WHERE rowid = (SELECT id FROM search_entry WHERE record_id = NEW.artifact_id);
  INSERT INTO search_index (rowid, title, body)
  SELECT
    e.id,
    a.title,
    (SELECT group_concat(j.value ->> 1, ' ') FROM json_each(NEW.segments) AS j)
  FROM search_entry AS e INNER JOIN artifact AS a ON a.id = e.record_id
  WHERE e.record_id = NEW.artifact_id;
END;

-- Renaming a transcript artifact keeps its text in the index.
DROP TRIGGER artifact_search_update;

CREATE TRIGGER artifact_search_update
AFTER UPDATE OF title, meeting_id ON artifact
BEGIN
  DELETE FROM search_index
  WHERE rowid = (SELECT id FROM search_entry WHERE record_id = OLD.id);
  DELETE FROM search_entry WHERE record_id = OLD.id;
  INSERT INTO search_entry (record_id, kind, meeting_id)
  SELECT NEW.id, 'artifact', NEW.meeting_id WHERE NEW.title IS NOT NULL;
  INSERT INTO search_index (rowid, title, body)
  SELECT
    e.id,
    NEW.title,
    (
      SELECT group_concat(j.value ->> 1, ' ')
      FROM transcript AS t, json_each(t.segments) AS j
      WHERE t.artifact_id = NEW.id
    )
  FROM search_entry AS e WHERE e.record_id = NEW.id;
END;
