-- Failure alerts for sources (issue #30), and a log of every email sent, so
-- volume can be checked against the budget.

-- Alert after this many consecutive problem runs: failed runs, or runs that
-- listed nothing from a source expected to list meetings.
ALTER TABLE source ADD COLUMN alert_after_runs INTEGER NOT NULL DEFAULT 3 CHECK (
  alert_after_runs >= 1
);

-- Whether a run that lists no meetings is a problem. Off for sources that
-- are often legitimately empty.
ALTER TABLE source ADD COLUMN expects_meetings INTEGER NOT NULL DEFAULT 1 CHECK (
  expects_meetings IN (0, 1)
);

-- One ongoing problem with a source. It stays open, and isn't emailed again,
-- until a healthy run resolves it.
CREATE TABLE source_alert (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'source_alert_[0-7]*'),
  source_id TEXT NOT NULL REFERENCES source (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('failing', 'empty')),
  opened_run_id TEXT NOT NULL REFERENCES import_run (id),
  opened_at TEXT NOT NULL,
  -- When the owner was emailed; null until a send succeeds, so it's retried.
  notified_at TEXT,
  resolved_run_id TEXT REFERENCES import_run (id),
  resolved_at TEXT
) STRICT;

-- At most one open alert per source.
CREATE UNIQUE INDEX source_alert_open ON source_alert (source_id)
WHERE
  resolved_at IS NULL;

-- Every email the app tries to send. Addresses aren't kept here.
CREATE TABLE email_send (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'email_send_[0-7]*'),
  kind TEXT NOT NULL CHECK (kind IN ('alert', 'confirmation', 'notice')),
  recipients INTEGER NOT NULL CHECK (recipients >= 1),
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  message_id TEXT,
  error TEXT,
  sent_at TEXT NOT NULL
) STRICT;

CREATE INDEX email_send_sent_at ON email_send (sent_at);
