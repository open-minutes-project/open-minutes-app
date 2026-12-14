-- Records link to the Internet Archive's copy whenever there is one, not only
-- once the publisher's link breaks, and the import asks the Wayback Machine
-- to save records it has no copy of (Hunter, 2026-12-14: the site keeps no
-- copies of its own). When a save was last asked for, so a lookup follows a
-- day later instead of a month.
ALTER TABLE link_check ADD COLUMN archive_requested_at TEXT;

-- Lookups now cover every link, so find the due ones without a scan.
CREATE INDEX link_check_archive_due ON link_check (archive_checked_at)
WHERE
  archive_url IS NULL;
