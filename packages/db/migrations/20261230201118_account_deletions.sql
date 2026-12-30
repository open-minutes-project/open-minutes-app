-- Deleting an account (ADR 0027).

-- Set on an account whose row had to stay because something refers to it. The
-- row then holds no name, address or words of the person's.
ALTER TABLE auth_user ADD COLUMN deleted_at TEXT;

-- Every account deleted, by ID alone. A restored backup can bring one back;
-- the ingest Worker deletes any account listed here again.
CREATE TABLE account_deletion (
  account_id TEXT PRIMARY KEY NOT NULL,
  deleted_at TEXT NOT NULL
) STRICT;
