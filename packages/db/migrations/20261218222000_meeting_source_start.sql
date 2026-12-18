-- The admin sources list shows each source's coverage, the earliest and
-- latest meeting it imported, and a source's page counts its meetings by
-- year (issue #144). Both read a source's meetings by start time.
CREATE INDEX meeting_source_start ON meeting (source_id, start_at);
