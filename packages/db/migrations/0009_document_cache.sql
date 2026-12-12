-- The document cache (issue #21): copies of agendas, minutes, packets and
-- attachments are kept in R2, keyed by content hash, so they outlive the
-- publisher's links.

-- When the import last downloaded the artifact's document to compare hashes.
-- Unchanged documents are downloaded again only after a few days.
ALTER TABLE artifact ADD COLUMN content_checked_at TEXT;

-- Storage growth, to check against the R2 budget: documents this run wrote to
-- R2 for the first time, and their bytes. Copies already there aren't counted.
ALTER TABLE import_run ADD COLUMN documents_stored INTEGER NOT NULL DEFAULT 0;

ALTER TABLE import_run ADD COLUMN bytes_stored INTEGER NOT NULL DEFAULT 0;
