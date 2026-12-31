-- 20261219202219_primegov_sources.sql left out the commission's time zone, so
-- its description and address each landed one column early.
UPDATE jurisdiction
SET
  time_zone = 'America/Los_Angeles',
  description = time_zone,
  url = description
WHERE
  id = 'jurisdiction_01ma7gabcae328b5wpfdjzdn28'
  AND time_zone LIKE 'The city%';
