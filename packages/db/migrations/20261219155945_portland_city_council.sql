-- The City of Portland, Oregon, read from portland.gov's agenda pages with the
-- portland-gov plugin: City Council (the twelve-member council elected by
-- district since January 2025) and its committees, current and past, as the
-- "Add a place" flow would add them, with presumed (unverified) legal bases.
-- The committees that sat from January 15, 2025 to March 30, 2026 keep that
-- term in their slugs on the site, so each maps on its own; the old and new
-- Community and Public Safety Committees are separate bodies.
-- cspell:disable
INSERT INTO division (id, parent_id, name, census_geoid) VALUES
  ('ocd-division/country:us/state:or/place:portland', 'ocd-division/country:us/state:or', 'Portland', '4159000')
ON CONFLICT (id) DO NOTHING;

INSERT INTO jurisdiction (id, division_id, name, classification, time_zone, url) VALUES
  ('jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'ocd-division/country:us/state:or/place:portland', 'City of Portland', 'city', 'America/Los_Angeles', 'https://www.portland.gov');

INSERT INTO body (
  id, jurisdiction_id, parent_id, name, classification, description, url, founding_date, dissolution_date
) VALUES
  ('body_01ma7gfmtcej8tj2t10710qt41', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', NULL, 'City Council', 'council', 'Portland''s legislative body since January 2025: twelve councilors, three from each of four districts.', 'https://www.portland.gov/council', NULL, NULL),
  ('body_01ma7gfmtcfa6b3n6nqjg8txw5', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Public Works Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/public-works-committee', NULL, NULL),
  ('body_01ma7gfmtcecprx07yhwf196mn', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Housing and Permitting Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/housing-and-permitting-committee', NULL, NULL),
  ('body_01ma7gfmtcfwprhwq6wht0h78b', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'City Life Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/city-life-committee', NULL, NULL),
  ('body_01ma7gfmtcfs6agecrdyy5pwwg', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Community and Public Safety Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/community-and-public-safety-committee', NULL, NULL),
  ('body_01ma7gfmtcfsvbqy3k7db26s0x', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Finance and Governance Committee of the Whole', 'committee', NULL, 'https://www.portland.gov/council/agenda/committee-whole', NULL, NULL),
  ('body_01ma7gfmtcf0cvsvgfxy1amr15', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Transportation and Infrastructure Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/transportation-and-infrastructure-committee-january-15-2025-march-30-2026', '2025-01-15', '2026-03-30'),
  ('body_01ma7gfmtcew88z36q6hsw3nck', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Finance Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/finance-committee-january-15-2025-march-30-2026', '2025-01-15', '2026-03-30'),
  ('body_01ma7gfmtce0894frnr29dvyxh', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Governance Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/governance-committee-january-15-2025-march-30-2026', '2025-01-15', '2026-03-30'),
  ('body_01ma7gfmtcf268sknmjssys8xy', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Arts and Economy Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/arts-and-economy-committee-january-15-2025-march-30-2026', '2025-01-15', '2026-03-30'),
  ('body_01ma7gfmtce5n9qejc86jh02k4', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Homelessness and Housing Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/homelessness-and-housing-committee-january-15-2025-march-30-2026', '2025-01-15', '2026-03-30'),
  ('body_01ma7gfmtcfb9bx818n105stk3', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Community and Public Safety Committee (2025–2026)', 'committee', NULL, 'https://www.portland.gov/council/agenda/community-and-public-safety-committee-january-15-2025-march-30-2026', '2025-01-15', '2026-03-30'),
  ('body_01ma7gfmtce4cbbd45fhqseqds', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Climate, Resilience, and Land Use Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/climate-resilience-and-land-use-committee-january-15-2025-march-30-2026', '2025-01-15', '2026-03-30'),
  ('body_01ma7gfmtcf8yvgd0xhxx9h3vf', 'jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k', 'body_01ma7gfmtcej8tj2t10710qt41', 'Labor and Workforce Development Committee', 'committee', NULL, 'https://www.portland.gov/council/agenda/labor-and-workforce-development-committee-january-15-2025-march-30-2026', '2025-01-15', '2026-03-30');

INSERT INTO body_relation (body_id, kind, other_body_id, date, note) VALUES
  ('body_01ma7gfmtcfb9bx818n105stk3', 'succeeded_by', 'body_01ma7gfmtcfs6agecrdyy5pwwg', '2026-03-31', 'The 2025–2026 committees'' terms ended March 30, 2026.');

INSERT INTO body_legal_basis (body_id, subject_kind, legal_authority_id, note) VALUES
  ('body_01ma7gfmtcej8tj2t10710qt41', 'governing_body', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: the city''s governing body, subject to the Public Meetings Law. Not yet verified.'),
  ('body_01ma7gfmtcfa6b3n6nqjg8txw5', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtcecprx07yhwf196mn', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtcfwprhwq6wht0h78b', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtcfs6agecrdyy5pwwg', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtcfsvbqy3k7db26s0x', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtcf0cvsvgfxy1amr15', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtcew88z36q6hsw3nck', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtce0894frnr29dvyxh', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtcf268sknmjssys8xy', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtce5n9qejc86jh02k4', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtcfb9bx818n105stk3', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtce4cbbd45fhqseqds', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.'),
  ('body_01ma7gfmtcf8yvgd0xhxx9h3vf', 'subcommittee', (SELECT id FROM legal_authority WHERE division_id = 'ocd-division/country:us/state:or' AND citation = 'ORS 192.610(5)'), 'Presumed: a committee of City Council, so a governing body under ORS 192.610(5). Not yet verified.');

-- Every agenda is in one listing, so one source reads them all; the body
-- mappings are the committees' path slugs (council's agendas have none).
INSERT INTO source (id, plugin_id, name, config, earliest_date, latest_date, expects_meetings) VALUES
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov', 'Portland: City Council and committees', '{}', '2025-01-01', NULL, 1);

INSERT INTO source_body (source_id, scheme, value, body_id) VALUES
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'council', 'body_01ma7gfmtcej8tj2t10710qt41'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'public-works-committee', 'body_01ma7gfmtcfa6b3n6nqjg8txw5'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'housing-and-permitting-committee', 'body_01ma7gfmtcecprx07yhwf196mn'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'city-life-committee', 'body_01ma7gfmtcfwprhwq6wht0h78b'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'community-and-public-safety-committee', 'body_01ma7gfmtcfs6agecrdyy5pwwg'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'committee-whole', 'body_01ma7gfmtcfsvbqy3k7db26s0x'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'transportation-and-infrastructure-committee-january-15-2025-march-30-2026', 'body_01ma7gfmtcf0cvsvgfxy1amr15'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'finance-committee-january-15-2025-march-30-2026', 'body_01ma7gfmtcew88z36q6hsw3nck'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'governance-committee-january-15-2025-march-30-2026', 'body_01ma7gfmtce0894frnr29dvyxh'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'arts-and-economy-committee-january-15-2025-march-30-2026', 'body_01ma7gfmtcf268sknmjssys8xy'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'homelessness-and-housing-committee-january-15-2025-march-30-2026', 'body_01ma7gfmtce5n9qejc86jh02k4'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'community-and-public-safety-committee-january-15-2025-march-30-2026', 'body_01ma7gfmtcfb9bx818n105stk3'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'climate-resilience-and-land-use-committee-january-15-2025-march-30-2026', 'body_01ma7gfmtce4cbbd45fhqseqds'),
  ('source_01ma7gfmtcf7yb7c93fwprxsya', 'portland-gov:body', 'labor-and-workforce-development-committee-january-15-2025-march-30-2026', 'body_01ma7gfmtcf8yvgd0xhxx9h3vf');
-- cspell:enable
