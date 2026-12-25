-- The Census list describes governments. It never creates bodies or sources.
-- Census IDs persist when a school changes from independent to dependent.
CREATE TABLE jurisdiction_directory (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'census' CHECK (source = 'census'),
  census_id TEXT UNIQUE NOT NULL,
  verified_division_id TEXT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  state TEXT NOT NULL,
  county_area TEXT,
  county_fips TEXT,
  place_fips TEXT,
  function_name TEXT,
  website TEXT,
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  parent_id TEXT,
  parent_name TEXT,
  words TEXT NOT NULL,
  release INTEGER NOT NULL,
  retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0,1)),
  jurisdiction_id TEXT UNIQUE REFERENCES jurisdiction(id)
) STRICT;
CREATE INDEX directory_state ON jurisdiction_directory(state, kind, name);
CREATE INDEX directory_kind ON jurisdiction_directory(kind, name);
CREATE INDEX directory_name ON jurisdiction_directory(name);
CREATE VIRTUAL TABLE directory_search USING fts5(
  words, content = 'jurisdiction_directory', content_rowid = 'id'
);

-- A tracking request is a place suggestion with a verified directory target.
-- Different people can independently request the same place.
CREATE UNIQUE INDEX pending_tracking_request ON proposal(proposed_by, target_id)
WHERE kind = 'place' AND status = 'pending' AND target_id GLOB 'census_*';

-- Two admins can start setup from the same listing. Roll back the losing
-- batch, including the place, bodies and any source it was about to create.
CREATE TRIGGER directory_link_once BEFORE UPDATE OF jurisdiction_id ON jurisdiction_directory
WHEN NEW.jurisdiction_id IS NOT NULL AND OLD.jurisdiction_id IS NOT NULL
  AND NEW.jurisdiction_id <> OLD.jurisdiction_id
BEGIN
  SELECT RAISE(ABORT, 'This listing already has a place');
END;

-- Reserve an independent TypeID when a request arrives. This lets SQLite
-- log each decision in the same write, including bulk rejections during
-- suspension and withdrawals racing with review. The timestamp is the actual
-- decision time, regardless of when the identifier was allocated.
ALTER TABLE proposal ADD COLUMN decision_event_id TEXT;
CREATE TRIGGER tracking_decision_log AFTER UPDATE OF status ON proposal
WHEN OLD.kind = 'place' AND OLD.target_id GLOB 'census_*'
  AND OLD.status = 'pending' AND NEW.status IN ('approved','rejected','closed','withdrawn')
BEGIN
  INSERT INTO audit_event (id, actor_id, actor_role, action, target_id, proposal_id, note, at)
  SELECT OLD.decision_event_id, id, role, 'tracking.' || NEW.status,
    NEW.target_id, NEW.id, NEW.review_note, NEW.reviewed_at
  FROM auth_user WHERE id=coalesce(NEW.reviewed_by,NEW.proposed_by);
END;
