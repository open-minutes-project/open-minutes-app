-- Link-health checks (issue #31). Published URLs are re-checked on a
-- schedule, so documents and videos that are taken down or moved are noticed
-- early. Rows are keyed by URL, not by artifact, so other kinds of links (such
-- as press coverage) can be checked by the same job later.
CREATE TABLE link_check (
  url TEXT PRIMARY KEY NOT NULL,
  -- ok: it answers. moved: it redirects somewhere else that answers.
  -- broken: gone (4xx or a "removed" page) on two checks in a row.
  -- unchecked: not checked yet, or the site's robots.txt doesn't allow it.
  status TEXT NOT NULL DEFAULT 'unchecked' CHECK (
    status IN ('unchecked', 'ok', 'moved', 'broken')
  ),
  -- The HTTP status of the last check; null after a network error.
  http_status INTEGER,
  -- Where a moved link ends up.
  final_url TEXT,
  -- What the last check found, for the admin page.
  detail TEXT,
  -- Failed checks in a row; a link is broken after two.
  failures INTEGER NOT NULL DEFAULT 0 CHECK (failures >= 0),
  checked_at TEXT,
  last_ok_at TEXT,
  -- A replacement found in the Internet Archive for a broken link.
  archive_url TEXT,
  archive_checked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- The job checks the links checked longest ago (never-checked first).
CREATE INDEX link_check_due ON link_check (checked_at);

CREATE INDEX link_check_status ON link_check (status);

-- Finds an artifact's versions by URL.
CREATE INDEX artifact_version_source_url ON artifact_version (source_url);
