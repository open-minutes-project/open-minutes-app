-- Who a transcript's numbered speakers are (#179, ADR 0021). Only people a
-- person has confirmed: names suggested from the meeting's words are worked
-- out when the page is made and never stored.
CREATE TABLE transcript_speaker (
  -- Numbers belong to one version: a transcript made again counts its voices
  -- afresh, so names on the old numbers stop applying.
  artifact_version_id TEXT NOT NULL REFERENCES artifact_version (id) ON DELETE CASCADE,
  speaker INTEGER NOT NULL CHECK (speaker >= 1),
  -- 'named': an elected or appointed official, or staff. 'commenter': a member
  -- of the public, whose name is never kept. 'unnamed': show only the number,
  -- even if a name could be suggested.
  kind TEXT NOT NULL CHECK (kind IN ('named', 'commenter', 'unnamed')),
  -- The person's record, when they have one.
  person_id TEXT REFERENCES person (id),
  name TEXT,
  -- Their title at the meeting, such as "County Administrator".
  role TEXT,
  confirmed_at TEXT NOT NULL,
  PRIMARY KEY (artifact_version_id, speaker),
  CHECK (
    (
      kind = 'named'
      AND name IS NOT NULL
      AND name <> ''
    )
    OR (
      kind <> 'named'
      AND name IS NULL
      AND role IS NULL
      AND person_id IS NULL
    )
  )
) STRICT;

CREATE INDEX transcript_speaker_person ON transcript_speaker (person_id);

-- Contributors can suggest names ('speakers'). SQLite can't change a CHECK, so
-- the table is rebuilt as in 20261213231635, with the columns, index and
-- trigger added since.
PRAGMA defer_foreign_keys = true;

CREATE TABLE proposal_copy AS
SELECT
  *
FROM
  proposal;

DROP TABLE proposal;

CREATE TABLE proposal (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'proposal_[0-7]*'),
  kind TEXT NOT NULL CHECK (
    kind IN (
      'meeting',
      'press',
      'report',
      'record',
      'channel',
      'place',
      'speakers'
    )
  ),
  -- The record it's about: any TypeID. For 'place', the place it's in, a
  -- directory listing, or empty for a new place. For 'speakers', the meeting.
  target_id TEXT NOT NULL,
  changes TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(changes)
    AND json_type(changes) = 'object'
  ),
  base TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(base)
    AND json_type(base) = 'object'
  ),
  reason TEXT NOT NULL CHECK (reason <> ''),
  evidence_url TEXT CHECK (
    evidence_url IS NULL
    OR evidence_url GLOB 'https://*'
  ),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'rejected', 'withdrawn', 'closed')
  ),
  proposed_by TEXT NOT NULL REFERENCES auth_user (id),
  created_at TEXT NOT NULL,
  reviewed_by TEXT REFERENCES auth_user (id),
  reviewed_at TEXT,
  review_note TEXT,
  decision_event_id TEXT
) STRICT;

INSERT INTO
  proposal (
    id,
    kind,
    target_id,
    changes,
    base,
    reason,
    evidence_url,
    status,
    proposed_by,
    created_at,
    reviewed_by,
    reviewed_at,
    review_note,
    decision_event_id
  )
SELECT
  id,
  kind,
  target_id,
  changes,
  base,
  reason,
  evidence_url,
  status,
  proposed_by,
  created_at,
  reviewed_by,
  reviewed_at,
  review_note,
  decision_event_id
FROM
  proposal_copy;

DROP TABLE proposal_copy;

CREATE INDEX proposal_status ON proposal (status, created_at);

CREATE INDEX proposal_by ON proposal (proposed_by, created_at);

CREATE INDEX proposal_target ON proposal (target_id, status);

CREATE UNIQUE INDEX pending_tracking_request ON proposal (proposed_by, target_id)
WHERE
  kind = 'place'
  AND status = 'pending'
  AND target_id GLOB 'census_*';

CREATE TRIGGER tracking_decision_log
AFTER UPDATE OF status ON proposal
WHEN OLD.kind = 'place'
AND OLD.target_id GLOB 'census_*'
AND OLD.status = 'pending'
AND NEW.status IN ('approved', 'rejected', 'closed', 'withdrawn')
BEGIN
  INSERT INTO audit_event (id, actor_id, actor_role, action, target_id, proposal_id, note, at)
  SELECT OLD.decision_event_id, id, role, 'tracking.' || NEW.status,
    NEW.target_id, NEW.id, NEW.review_note, NEW.reviewed_at
  FROM auth_user WHERE id = coalesce(NEW.reviewed_by, NEW.proposed_by);
END;
