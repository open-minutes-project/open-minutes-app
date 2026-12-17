-- agenda item transcript start (#134)
-- Where an agenda item's discussion starts in one transcript, when a source
-- publishes it or a person has verified it. Never estimated. The offset is
-- specific to that transcript artifact, since another recording or version
-- may not share its timing.

ALTER TABLE agenda_item
ADD COLUMN transcript_artifact_id TEXT REFERENCES artifact (id) ON DELETE SET NULL;

ALTER TABLE agenda_item
ADD COLUMN transcript_start_ms INTEGER CHECK (
  transcript_start_ms IS NULL
  OR transcript_start_ms >= 0
);
