-- Oregon City and Wilsonville, Oregon, and Vancouver, Washington, read from
-- their CivicClerk portals (the civicclerk plugin), as the "Add a place" flow
-- would add them (packages/db/src/jurisdictions.ts): the division, the city,
-- its governing body and planning commission, a presumed (unverified) legal
-- basis for each, and a source mapping each body's event category. Other
-- categories (committees, boards) are skipped until an admin maps them.
-- Oregon City's CivicClerk history starts in July 2024; earlier meetings are
-- on its old CivicPlus site.
-- cspell:disable
INSERT INTO division (id, parent_id, name, census_geoid) VALUES
  ('ocd-division/country:us/state:wa', 'ocd-division/country:us', 'Washington', '53')
ON CONFLICT (id) DO NOTHING;

INSERT INTO division (id, parent_id, name, census_geoid) VALUES
  ('ocd-division/country:us/state:or/place:oregon_city', 'ocd-division/country:us/state:or', 'Oregon City', '4155200'),
  ('ocd-division/country:us/state:or/place:wilsonville', 'ocd-division/country:us/state:or', 'Wilsonville', '4182800'),
  ('ocd-division/country:us/state:wa/place:vancouver', 'ocd-division/country:us/state:wa', 'Vancouver', '5374060')
ON CONFLICT (id) DO NOTHING;

INSERT INTO jurisdiction (id, division_id, name, classification, time_zone, url) VALUES
  ('jurisdiction_01ma6t1z2dedsrbesq622gdncd', 'ocd-division/country:us/state:or/place:oregon_city', 'City of Oregon City', 'city', 'America/Los_Angeles', 'https://www.orcity.org'),
  ('jurisdiction_01ma6t1z2hegvab47czzmj64r1', 'ocd-division/country:us/state:or/place:wilsonville', 'City of Wilsonville', 'city', 'America/Los_Angeles', 'https://www.wilsonvilleoregon.gov'),
  ('jurisdiction_01ma6t1z2hfcas36bvp1et23kb', 'ocd-division/country:us/state:wa/place:vancouver', 'City of Vancouver', 'city', 'America/Los_Angeles', 'https://www.cityofvancouver.us');

INSERT INTO body (id, jurisdiction_id, name, classification) VALUES
  ('body_01ma6t1z2hefpr7frtvd7z2y8g', 'jurisdiction_01ma6t1z2dedsrbesq622gdncd', 'City Commission', 'commission'),
  ('body_01ma6t1z2he928vn42q12r8ep0', 'jurisdiction_01ma6t1z2dedsrbesq622gdncd', 'Planning Commission', 'commission'),
  ('body_01ma6t1z2hfpnsm0zcq7377m3d', 'jurisdiction_01ma6t1z2hegvab47czzmj64r1', 'City Council', 'council'),
  ('body_01ma6t1z2he168jyk1yjw4k1jq', 'jurisdiction_01ma6t1z2hegvab47czzmj64r1', 'Planning Commission', 'commission'),
  ('body_01ma6t1z2jehvs8srf1t8nh31x', 'jurisdiction_01ma6t1z2hfcas36bvp1et23kb', 'City Council', 'council'),
  ('body_01ma6t1z2jescb4f6f6jwym537', 'jurisdiction_01ma6t1z2hfcas36bvp1et23kb', 'Planning Commission', 'commission');

-- Washington's act has no governing-body citation of its own in
-- @pma/legal, so the basis cites the act.
INSERT INTO legal_authority (id, division_id, citation, label, kind, source_url) VALUES
  ('legal_authority_01ma6t1z2jffzsews3px3spadd', 'ocd-division/country:us/state:wa', 'RCW 42.30', 'Open Public Meetings Act', 'open_meetings_act', NULL)
ON CONFLICT (division_id, citation) DO NOTHING;

INSERT INTO body_legal_basis (body_id, subject_kind, legal_authority_id, note) VALUES
  ('body_01ma6t1z2hefpr7frtvd7z2y8g', 'governing_body', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: subject to the Public Meetings Law as a governing body, like Happy Valley''s. Not yet verified.'),
  ('body_01ma6t1z2he928vn42q12r8ep0', 'governing_body', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: subject to the Public Meetings Law as a governing body, like Happy Valley''s. Not yet verified.'),
  ('body_01ma6t1z2hfpnsm0zcq7377m3d', 'governing_body', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: subject to the Public Meetings Law as a governing body, like Happy Valley''s. Not yet verified.'),
  ('body_01ma6t1z2he168jyk1yjw4k1jq', 'governing_body', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: subject to the Public Meetings Law as a governing body, like Happy Valley''s. Not yet verified.'),
  ('body_01ma6t1z2jehvs8srf1t8nh31x', 'governing_body', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:wa' AND citation = 'RCW 42.30'), 'Presumed: subject to the Open Public Meetings Act as a governing body. Not yet verified.'),
  ('body_01ma6t1z2jescb4f6f6jwym537', 'governing_body', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:wa' AND citation = 'RCW 42.30'), 'Presumed: subject to the Open Public Meetings Act as a governing body. Not yet verified.');

INSERT INTO source (id, plugin_id, name, config, earliest_date, latest_date, expects_meetings) VALUES
  ('source_01ma6t1z2je9wtrcanzgtexnad', 'civicclerk', 'Oregon City: CivicClerk', '{"tenant":"oregoncityor"}', '2024-07-01', NULL, 1),
  ('source_01ma6t1z2jem6s6aey9pq7c90j', 'civicclerk', 'Wilsonville: CivicClerk', '{"tenant":"wilsonvilleor"}', '2024-01-01', NULL, 1),
  ('source_01ma6t1z2jegh9mefpjt8ec4y2', 'civicclerk', 'Vancouver, WA: CivicClerk', '{"tenant":"vancouverwa"}', '2024-01-01', NULL, 1);

-- Category IDs from each portal's /v1/EventCategories (2026-12-19).
INSERT INTO source_body (source_id, scheme, value, body_id) VALUES
  ('source_01ma6t1z2je9wtrcanzgtexnad', 'civicclerk:category', '26', 'body_01ma6t1z2hefpr7frtvd7z2y8g'),
  ('source_01ma6t1z2je9wtrcanzgtexnad', 'civicclerk:category', '27', 'body_01ma6t1z2he928vn42q12r8ep0'),
  ('source_01ma6t1z2jem6s6aey9pq7c90j', 'civicclerk:category', '26', 'body_01ma6t1z2hfpnsm0zcq7377m3d'),
  ('source_01ma6t1z2jem6s6aey9pq7c90j', 'civicclerk:category', '27', 'body_01ma6t1z2he168jyk1yjw4k1jq'),
  ('source_01ma6t1z2jegh9mefpjt8ec4y2', 'civicclerk:category', '26', 'body_01ma6t1z2jehvs8srf1t8nh31x'),
  ('source_01ma6t1z2jegh9mefpjt8ec4y2', 'civicclerk:category', '30', 'body_01ma6t1z2jescb4f6f6jwym537');
-- cspell:enable
