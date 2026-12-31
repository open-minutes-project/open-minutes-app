-- Searches an account keeps, to run again. What someone looks for can say a
-- lot about them, so this holds no date, and neither the ID nor a rowid says
-- when or in what order they were saved.
CREATE TABLE saved_search (
  -- A random UUID.
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
  query TEXT NOT NULL,
  -- No foreign keys: a search whose place or body is gone says so instead of
  -- disappearing or searching everywhere.
  jurisdiction_id TEXT,
  body_id TEXT,
  artifact_type TEXT,
  transcript TEXT CHECK (transcript IN ('yes', 'no')),
  -- The words in lower case and the filters, to find the same search again.
  search_key TEXT NOT NULL,
  UNIQUE (user_id, search_key)
) STRICT, WITHOUT ROWID;
