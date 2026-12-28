-- Weekly rechecks. Routine runs re-read only a source's last few weeks, so
-- minutes approved or files replaced later were never seen. The ingest Worker
-- starts a backfill of each source's last six months once a week to catch
-- them, marked here to tell it from an admin's own backfill.
ALTER TABLE source_backfill ADD COLUMN recheck INTEGER NOT NULL DEFAULT 0 CHECK (recheck IN (0, 1));

CREATE INDEX source_backfill_recheck ON source_backfill (source_id, created_at) WHERE recheck = 1;
