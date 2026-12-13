-- Plugin code saved in the admin editor, run in sandboxes (Dynamic Workers)
-- by the ingest Worker (docs/research/us-wide-standardization.md, phase 2).
-- A plugin with no active version here runs the bundle built from the
-- repository's plugins/ directory. Versions are kept, never edited: a change
-- is a new draft, and activating it retires the one before.
CREATE TABLE plugin_version (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'plugin_version_[0-7]*'),
  plugin_id TEXT NOT NULL CHECK (plugin_id GLOB '[a-z0-9]*'),
  -- The version the code declares, read from it when saved.
  version TEXT NOT NULL,
  -- One ES module whose default export is the plugin; it may import
  -- "@pma/source-sdk".
  code TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'active', 'retired')
  ),
  -- What changed, from whoever saved it.
  note TEXT,
  -- JSON of the last test run (settings, range, outcome), for review before
  -- activating.
  test_report TEXT CHECK (test_report IS NULL OR json_valid(test_report)),
  created_by TEXT REFERENCES auth_user (id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  activated_at TEXT,
  UNIQUE (plugin_id, sha256)
) STRICT;

CREATE UNIQUE INDEX plugin_version_active ON plugin_version (plugin_id)
WHERE status = 'active';

-- Nothing edits a saved version's code.
CREATE TRIGGER plugin_version_code_immutable
BEFORE UPDATE OF plugin_id, code, sha256 ON plugin_version
BEGIN
  SELECT RAISE(ABORT, 'plugin code is immutable: save a new version');
END;
