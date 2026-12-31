-- Some publishers give a meeting's date but not when it starts. Its `start_at`
-- is then midnight in its own time zone, and this says not to show that time.
ALTER TABLE meeting ADD COLUMN start_time_unknown INTEGER NOT NULL DEFAULT 0
  CHECK (start_time_unknown IN (0, 1));

-- Imports have stored these as midnight until now. All of these sources' places
-- are on Pacific time, where midnight is 07:00 or 08:00 UTC, and none of their
-- meetings start at 11 pm or 1 am. Starts a person set are left alone.
UPDATE meeting SET start_time_unknown = 1
WHERE time_zone = 'America/Los_Angeles'
  AND substr(start_at, 12, 5) IN ('07:00', '08:00')
  AND source_id IN (
    SELECT id FROM source WHERE plugin_id IN ('boardbook', 'granicus', 'legistar')
  )
  AND NOT EXISTS (
    SELECT 1 FROM field_provenance AS p
    WHERE p.record_id = meeting.id AND p.field = 'start_at' AND p.locked = 1
  );

-- Plugins for platforms used in many places no longer assume Pacific time.
-- Every source of theirs so far is on it.
UPDATE source SET config = json_set(config, '$.timeZone', 'America/Los_Angeles')
WHERE plugin_id IN (
    'boardbook', 'civicclerk', 'diligent-community', 'granicus', 'legistar',
    'primegov'
  )
  AND json_extract(config, '$.timeZone') IS NULL;

-- Metro enters a staff member's name where Legistar keeps a matter's name, so
-- its matters were titled with names. Each takes its first agenda item's title,
-- as new ones now do.
UPDATE matter SET title = (
  SELECT i.title FROM agenda_item AS i
  INNER JOIN meeting AS m ON m.id = i.meeting_id
  WHERE i.matter_id = matter.id
  ORDER BY m.start_at, i.position LIMIT 1
)
WHERE id IN (
    SELECT record_id FROM external_identifier
    WHERE scheme GLOB 'legistar:*:matter'
  )
  AND EXISTS (SELECT 1 FROM agenda_item AS i WHERE i.matter_id = matter.id);
