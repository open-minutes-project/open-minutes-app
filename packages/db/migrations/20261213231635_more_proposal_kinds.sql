-- More things contributors can suggest (ADR 0012): a missing record's link
-- ('record'), a channel where a body posts recordings ('channel'), and a
-- public body or place to add ('place'). SQLite can't change a CHECK, so the
-- table is rebuilt: copied aside, dropped, made again under its own name and
-- refilled, so audit_event's references to it hold again by the end, when
-- the deferred foreign keys are checked.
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
    kind IN ('meeting', 'press', 'report', 'record', 'channel', 'place')
  ),
  -- The record it's about: any TypeID. For 'place', the place it's in, or
  -- empty for a new place.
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
  review_note TEXT
) STRICT;

INSERT INTO
  proposal
SELECT
  *
FROM
  proposal_copy;

DROP TABLE proposal_copy;

CREATE INDEX proposal_status ON proposal (status, created_at);

CREATE INDEX proposal_by ON proposal (proposed_by, created_at);

CREATE INDEX proposal_target ON proposal (target_id, status);
