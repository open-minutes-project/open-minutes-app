-- Why the Wayback Machine refused the last save request for a link, if it
-- did (such as HTTP 429 for anonymous automated clients), for diagnosing; a
-- refused save no longer blocks the lookups that follow it.
ALTER TABLE link_check ADD COLUMN archive_save_error TEXT;
