-- The import pipeline (issue #18): sources, import runs, raw payloads, and
-- record-level ownership (ADR 0006).

-- One configured way of collecting data: a plugin plus its settings. The
-- settings are validated against the plugin's configSchema before every run.
CREATE TABLE source (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'source_[0-7]*'),
  plugin_id TEXT NOT NULL,
  name TEXT NOT NULL,
  config TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config)),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  -- Scheduled runs list meetings from this many days back to this many ahead.
  lookback_days INTEGER NOT NULL DEFAULT 30 CHECK (lookback_days >= 0),
  lookahead_days INTEGER NOT NULL DEFAULT 60 CHECK (lookahead_days >= 0),
  last_run_id TEXT,
  last_success_run_id TEXT,
  last_success_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- Maps the body identifiers a plugin emits (`example:body` → `council`) to
-- bodies in the app. A meeting naming an unmapped body is rejected.
CREATE TABLE source_body (
  source_id TEXT NOT NULL REFERENCES source (id) ON DELETE CASCADE,
  scheme TEXT NOT NULL,
  value TEXT NOT NULL,
  body_id TEXT NOT NULL REFERENCES body (id),
  PRIMARY KEY (source_id, scheme, value)
) STRICT;

-- The plugin's small key-value store, scoped to one source.
CREATE TABLE source_cache (
  source_id TEXT NOT NULL REFERENCES source (id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TEXT,
  PRIMARY KEY (source_id, key)
) STRICT;

-- One execution of a source.
CREATE TABLE import_run (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'import_run_[0-7]*'),
  source_id TEXT NOT NULL REFERENCES source (id),
  trigger TEXT NOT NULL CHECK (trigger IN ('schedule', 'manual', 'replay')),
  -- For a replay: the run whose raw payloads were parsed again.
  replay_of_id TEXT REFERENCES import_run (id),
  status TEXT NOT NULL DEFAULT 'running' CHECK (
    status IN ('running', 'succeeded', 'partial', 'failed')
  ),
  plugin_id TEXT NOT NULL,
  plugin_version TEXT NOT NULL,
  range_from TEXT,
  range_to TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  meetings_listed INTEGER NOT NULL DEFAULT 0,
  meetings_created INTEGER NOT NULL DEFAULT 0,
  meetings_updated INTEGER NOT NULL DEFAULT 0,
  meetings_failed INTEGER NOT NULL DEFAULT 0,
  versions_added INTEGER NOT NULL DEFAULT 0,
  -- JSON array of { ref?, message } for whatever failed.
  errors TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(errors)),
  -- JSON array of the plugin's log lines.
  log TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(log))
) STRICT;

CREATE INDEX import_run_source ON import_run (source_id, started_at);

-- An untouched response a plugin read. The body is in R2 at `r2_key`.
CREATE TABLE raw_payload (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'raw_payload_[0-7]*'),
  import_run_id TEXT NOT NULL REFERENCES import_run (id),
  url TEXT NOT NULL,
  media_type TEXT NOT NULL,
  -- HTTP status, when the plugin kept a non-200 response (a redirect).
  status INTEGER,
  byte_size INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  -- The meeting ref it was read for; null for listings.
  ref TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX raw_payload_run ON raw_payload (import_run_id);

-- Which source owns each imported record, and the run and payload that last
-- wrote it (ADR 0006). Null for records entered by hand or seeded.
ALTER TABLE meeting ADD COLUMN source_id TEXT REFERENCES source (id);

ALTER TABLE meeting ADD COLUMN last_import_run_id TEXT REFERENCES import_run (
  id
);

ALTER TABLE meeting ADD COLUMN last_raw_payload_id TEXT REFERENCES raw_payload (
  id
);

-- The latest ref to read this meeting with. Refs can change between runs;
-- meetings are matched by identifiers, never by ref.
ALTER TABLE meeting ADD COLUMN source_ref TEXT;

CREATE INDEX meeting_source_ref ON meeting (source_id, source_ref);

ALTER TABLE agenda_item ADD COLUMN source_id TEXT REFERENCES source (id);

ALTER TABLE agenda_item ADD COLUMN last_import_run_id TEXT REFERENCES import_run (
  id
);

ALTER TABLE artifact ADD COLUMN source_id TEXT REFERENCES source (id);

ALTER TABLE artifact ADD COLUMN last_import_run_id TEXT REFERENCES import_run (
  id
);

ALTER TABLE matter ADD COLUMN source_id TEXT REFERENCES source (id);
