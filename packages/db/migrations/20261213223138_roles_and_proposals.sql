-- Roles and contributions (ADR 0012): readers sign in by email link,
-- contributors propose changes, admins review them. Every change a person
-- makes is an audit event.

-- Roles are 'reader', 'contributor' and 'admin'. The column's default stays
-- 'user' (SQLite can't change a default without rebuilding the table, which
-- other tables reference); Better Auth writes 'reader' on sign-up, and the
-- app treats any other value as a reader.
UPDATE auth_user
SET
  role = 'reader'
WHERE
  role NOT IN ('admin', 'contributor');

-- A suspended person can't sign in, propose or report. Set by an admin.
ALTER TABLE auth_user ADD COLUMN suspended_at TEXT;

ALTER TABLE auth_user ADD COLUMN suspended_reason TEXT;

-- A reader's request to become a contributor: why, in their words.
ALTER TABLE auth_user ADD COLUMN contributor_request TEXT;

ALTER TABLE auth_user ADD COLUMN contributor_requested_at TEXT;

-- Whether to email a contributor when their proposal is decided.
ALTER TABLE auth_user ADD COLUMN notify_decisions INTEGER NOT NULL DEFAULT 1 CHECK (notify_decisions IN (0, 1));

-- A change a contributor asks for, or a problem a reader reports. Applied
-- only when an admin approves it.
CREATE TABLE proposal (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'proposal_[0-7]*'),
  -- 'meeting': correct a meeting's details. 'press': suggest a news article.
  -- 'report': a reader's note about a problem, with no changes.
  kind TEXT NOT NULL CHECK (kind IN ('meeting', 'press', 'report')),
  -- The record it's about: any TypeID.
  target_id TEXT NOT NULL,
  -- Field → proposed value (JSON). Empty for reports.
  changes TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(changes)
    AND json_type(changes) = 'object'
  ),
  -- The same fields' values when it was proposed, to show what changed since.
  base TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(base)
    AND json_type(base) = 'object'
  ),
  -- Why, in the proposer's words. Plain text.
  reason TEXT NOT NULL CHECK (reason <> ''),
  -- Where the right value can be seen, such as the government's own page.
  evidence_url TEXT CHECK (
    evidence_url IS NULL
    OR evidence_url GLOB 'https://*'
  ),
  -- 'closed' is a handled report.
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'rejected', 'withdrawn', 'closed')
  ),
  proposed_by TEXT NOT NULL REFERENCES auth_user (id),
  created_at TEXT NOT NULL,
  reviewed_by TEXT REFERENCES auth_user (id),
  reviewed_at TEXT,
  review_note TEXT
) STRICT;

CREATE INDEX proposal_status ON proposal (status, created_at);

CREATE INDEX proposal_by ON proposal (proposed_by, created_at);

CREATE INDEX proposal_target ON proposal (target_id, status);

-- Every change a person made, and every decision, in order. Never updated or
-- deleted: an undo is a new event.
CREATE TABLE audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'audit_event_[0-7]*'),
  actor_id TEXT NOT NULL REFERENCES auth_user (id),
  -- The actor's role at the time.
  actor_role TEXT NOT NULL,
  -- Such as 'meeting.edit', 'proposal.approve', 'user.role'.
  action TEXT NOT NULL CHECK (action <> ''),
  -- The record acted on: a TypeID or a user ID.
  target_id TEXT NOT NULL,
  -- The field changed, for edits.
  field TEXT,
  -- JSON values before and after, for edits and role changes.
  before TEXT CHECK (
    before IS NULL
    OR json_valid(before)
  ),
  after TEXT CHECK (
    after IS NULL
    OR json_valid(after)
  ),
  proposal_id TEXT REFERENCES proposal (id),
  -- The proposer's reason or the reviewer's note.
  note TEXT,
  -- Where the new value can be seen.
  evidence_url TEXT,
  at TEXT NOT NULL
) STRICT;

CREATE INDEX audit_event_target ON audit_event (target_id, at);

CREATE INDEX audit_event_actor ON audit_event (actor_id, at);

CREATE TRIGGER audit_event_no_update
BEFORE UPDATE ON audit_event
BEGIN
  SELECT RAISE(ABORT, 'audit events are append-only');
END;

CREATE TRIGGER audit_event_no_delete
BEFORE DELETE ON audit_event
BEGIN
  SELECT RAISE(ABORT, 'audit events are append-only');
END;

-- Counts for rate limits that aren't Better Auth's own, such as sign-in
-- emails per address. The key holds no address: it's hashed.
CREATE TABLE rate_counter (
  key TEXT PRIMARY KEY NOT NULL,
  window_start TEXT NOT NULL,
  count INTEGER NOT NULL CHECK (count >= 0)
) STRICT;

-- Sign-in links and proposal decisions are logged for the email budget too.
CREATE TABLE email_send_new (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'email_send_[0-7]*'),
  kind TEXT NOT NULL CHECK (
    kind IN ('alert', 'confirmation', 'notice', 'sign-in', 'decision')
  ),
  recipients INTEGER NOT NULL CHECK (recipients >= 1),
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  message_id TEXT,
  error TEXT,
  sent_at TEXT NOT NULL
) STRICT;

INSERT INTO
  email_send_new
SELECT
  *
FROM
  email_send;

DROP TABLE email_send;

ALTER TABLE email_send_new
RENAME TO email_send;

CREATE INDEX email_send_sent_at ON email_send (sent_at);
