-- A stale form must never enable a paused source or roll back newer mappings.
-- Abort the whole batch, even if two edits passed the HTTP check together.
ALTER TABLE source ADD COLUMN edit_version INTEGER NOT NULL DEFAULT 0;
CREATE TRIGGER check_source_edit BEFORE UPDATE OF edit_version ON source
WHEN NEW.edit_version <> OLD.edit_version + 1
BEGIN
  SELECT RAISE(ABORT, 'Stale source edit');
END;
