-- Resumable backfills (issue #143). A backfill imports a source's history in
-- date chunks small enough for one run, newest first, and saves its place
-- after each chunk, so a long history finishes over many runs instead of one
-- run starting over. Routine runs only list the recent window.

CREATE TABLE source_backfill (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'source_backfill_[0-7]*'),
  source_id TEXT NOT NULL REFERENCES source (id) ON DELETE CASCADE,
  range_from TEXT NOT NULL CHECK (date(range_from) = range_from),
  range_to TEXT NOT NULL CHECK (date(range_to) = range_to),
  -- The newest date not yet imported: the next chunk ends here. It moves
  -- back a chunk at a time; once before range_from, the backfill is done.
  cursor TEXT NOT NULL CHECK (date(cursor) = cursor),
  -- The next chunk's length. Halved when a chunk runs out of time, doubled
  -- after a quick one.
  chunk_days INTEGER NOT NULL DEFAULT 90 CHECK (chunk_days BETWEEN 1 AND 365),
  status TEXT NOT NULL DEFAULT 'active' CHECK (
    status IN ('active', 'paused', 'done', 'failed', 'cancelled')
  ),
  -- Chunks in a row that failed to list; three fail the backfill.
  failures INTEGER NOT NULL DEFAULT 0 CHECK (failures >= 0),
  chunks_done INTEGER NOT NULL DEFAULT 0 CHECK (chunks_done >= 0),
  meetings_created INTEGER NOT NULL DEFAULT 0,
  meetings_updated INTEGER NOT NULL DEFAULT 0,
  meetings_failed INTEGER NOT NULL DEFAULT 0,
  last_run_id TEXT REFERENCES import_run (id),
  last_error TEXT,
  -- The admin who started it; null for one a migration added.
  requested_by TEXT REFERENCES auth_user (id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  finished_at TEXT,
  CHECK (range_from <= range_to)
) STRICT;

-- One open (active or paused) backfill per source.
CREATE UNIQUE INDEX source_backfill_open ON source_backfill (source_id) WHERE status IN ('active', 'paused');

CREATE INDEX source_backfill_status ON source_backfill (status);

-- A backfill's chunk runs. They don't count toward the source's health,
-- alerts or last success, which describe its routine runs.
ALTER TABLE import_run ADD COLUMN backfill_id TEXT REFERENCES source_backfill (id);

CREATE INDEX import_run_backfill ON import_run (backfill_id);

-- NCSD's BoardBook lists meetings back to 2015; the source started at 2025.
UPDATE source
SET earliest_date = '2015-01-01'
WHERE id = 'source_01m9p2hwsne5tapcn1z89ns28e';

INSERT INTO source_backfill (id, source_id, range_from, range_to, cursor)
VALUES (
  'source_backfill_01ma34w1w6ej29js6r14acw7ty',
  'source_01m9p2hwsne5tapcn1z89ns28e',
  '2015-01-01',
  '2024-12-31',
  '2024-12-31'
);
