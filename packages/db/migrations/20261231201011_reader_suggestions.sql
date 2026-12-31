-- Anyone with an account can suggest speakers' names and report a wrong link
-- (#336, ADR 0028). Each suggestion keeps the role of whoever sent it, so a
-- published change can say "a reader" or "a contributor" even after their role
-- changes or their account is deleted. Until now only contributors could send
-- anything but reports and tracking requests.
--
-- SQLite can't change a CHECK, so the table is rebuilt as in 20261228062628.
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
      'speakers',
      'link'
    )
  ),
  -- The record it's about: any TypeID. For 'place', the place it's in, a
  -- directory listing, or empty for a new place. For 'speakers' and 'link',
  -- the meeting.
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
  -- Their role when they sent it, which is what the public is told.
  proposer_role TEXT NOT NULL DEFAULT 'reader' CHECK (
    proposer_role IN ('reader', 'contributor', 'admin')
  ),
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
    proposer_role,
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
  CASE
    WHEN (
      SELECT
        role
      FROM
        auth_user
      WHERE
        id = proposed_by
    ) = 'admin' THEN 'admin'
    WHEN kind = 'report'
    OR target_id GLOB 'census_*' THEN coalesce(
      (
        SELECT
          role
        FROM
          auth_user
        WHERE
          id = proposed_by
          AND role = 'contributor'
      ),
      'reader'
    )
    ELSE 'contributor'
  END,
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

-- Set when a reader says the link is wrong, so it's checked before the rest.
ALTER TABLE link_check
ADD COLUMN requested_at TEXT;

CREATE INDEX link_check_requested ON link_check (requested_at)
WHERE
  requested_at IS NOT NULL;
