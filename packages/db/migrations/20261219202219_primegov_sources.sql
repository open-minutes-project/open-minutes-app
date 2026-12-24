-- Multnomah County and the City of Gresham, Oregon, read from their PrimeGov
-- portals (the primegov plugin), as the "Add a place" flow would add them
-- (packages/db/src/jurisdictions.ts): the division, the county or city, its
-- governing body, a presumed (unverified) legal basis for each, and a source
-- mapping each PrimeGov committee to a body.
--
-- Multnomah County moved its Board meetings to PrimeGov in December 2026;
-- earlier meetings are on its Granicus site and aren't read here. Gresham's
-- portal goes back to 2009; history before 2025 is left to a backfill, as for
-- the other sources. Gresham's portal lists the Redevelopment Commission under
-- two committees (2, and a misspelled 4), and files "Notice of Possible
-- Quorum" notices, which aren't meetings of the council, under the council:
-- title rules skip those and route GRDC executive sessions.
-- cspell:disable
INSERT INTO division (id, parent_id, name, census_geoid) VALUES
  ('ocd-division/country:us/state:or/county:multnomah', 'ocd-division/country:us/state:or', 'Multnomah County', '41051'),
  ('ocd-division/country:us/state:or/place:gresham', 'ocd-division/country:us/state:or', 'Gresham', '4131250')
ON CONFLICT (id) DO NOTHING;

INSERT INTO jurisdiction (id, division_id, name, classification, time_zone, description, url) VALUES
  ('jurisdiction_01ma7gabc6fca9y7cxjmc04cwg', 'ocd-division/country:us/state:or/county:multnomah', 'Multnomah County', 'county', 'America/Los_Angeles', NULL, 'https://multco.us'),
  ('jurisdiction_01ma7gabcaepp9kgaxr9zbyg1q', 'ocd-division/country:us/state:or/place:gresham', 'City of Gresham', 'city', 'America/Los_Angeles', NULL, 'https://www.greshamoregon.gov'),
  ('jurisdiction_01ma7gabcae328b5wpfdjzdn28', 'ocd-division/country:us/state:or/place:gresham', 'Gresham Redevelopment Commission', 'special_district', 'The city''s urban renewal agency, whose board is the Gresham City Council.', 'https://www.greshamoregon.gov/grdc', NULL);

INSERT INTO body (id, jurisdiction_id, name, classification, description) VALUES
  ('body_01ma7gabcafw4v4hbkjjt8xhjw', 'jurisdiction_01ma7gabc6fca9y7cxjmc04cwg', 'Board of County Commissioners', 'board', 'The county''s governing body. Holds regular meetings and board briefings.'),
  ('body_01ma7gabcaf9grstg57e5d4gy8', 'jurisdiction_01ma7gabcaepp9kgaxr9zbyg1q', 'City Council', 'council', NULL),
  ('body_01ma7gabcafbzrasg11jj8qsqd', 'jurisdiction_01ma7gabcae328b5wpfdjzdn28', 'Redevelopment Commission Board', 'board', 'The Gresham City Council sitting as the commission''s board.');

INSERT INTO body_legal_basis (body_id, subject_kind, legal_authority_id, note) VALUES
  ('body_01ma7gabcafw4v4hbkjjt8xhjw', 'governing_body', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: subject to the Public Meetings Law as a governing body, like Clackamas County''s board. Not yet verified.'),
  ('body_01ma7gabcaf9grstg57e5d4gy8', 'governing_body', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: subject to the Public Meetings Law as a governing body, like Happy Valley''s. Not yet verified.'),
  ('body_01ma7gabcafbzrasg11jj8qsqd', 'governing_body', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: subject to the Public Meetings Law as a governing body, like Happy Valley''s Urban Renewal Agency. Not yet verified.');

INSERT INTO source (id, plugin_id, name, config, earliest_date, latest_date, expects_meetings, title_rules) VALUES
  ('source_01ma7gabcbe3rrk70n3eam8b9e', 'primegov', 'Multnomah County: PrimeGov', '{"baseUrl":"https://multco.primegov.com"}', '2026-12-01', NULL, 1, '[]'),
  ('source_01ma7gabcbf4pb5hk65s9fshae', 'primegov', 'Gresham: PrimeGov', '{"baseUrl":"https://gresham.primegov.com"}', '2025-01-01', NULL, 1, '[{"titleIncludes":"Notice of Possible","bodyId":null},{"titleIncludes":"GRDC","bodyId":"body_01ma7gabcafbzrasg11jj8qsqd"},{"titleIncludes":"Redevelopment Commission","bodyId":"body_01ma7gabcafbzrasg11jj8qsqd"}]');

-- Committee IDs from each portal's committee list (2026-12-19).
INSERT INTO source_body (source_id, scheme, value, body_id) VALUES
  ('source_01ma7gabcbe3rrk70n3eam8b9e', 'primegov:body', 'multco.primegov.com:committee:1', 'body_01ma7gabcafw4v4hbkjjt8xhjw'),
  ('source_01ma7gabcbf4pb5hk65s9fshae', 'primegov:body', 'gresham.primegov.com:committee:1', 'body_01ma7gabcaf9grstg57e5d4gy8'),
  ('source_01ma7gabcbf4pb5hk65s9fshae', 'primegov:body', 'gresham.primegov.com:committee:2', 'body_01ma7gabcafbzrasg11jj8qsqd'),
  ('source_01ma7gabcbf4pb5hk65s9fshae', 'primegov:body', 'gresham.primegov.com:committee:4', 'body_01ma7gabcafbzrasg11jj8qsqd');
-- cspell:enable
