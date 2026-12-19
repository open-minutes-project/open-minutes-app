-- Portland Public Schools and Beaverton School District, whose boards post
-- their meetings on BoardBook like NCSD's (organizations 915 and 1443).
-- Division IDs and Census GEOIDs are from ocd-division-ids' country-us.csv.

INSERT INTO division (id, parent_id, name, census_geoid) VALUES
  (
    'ocd-division/country:us/state:or/county:multnomah',
    'ocd-division/country:us/state:or',
    'Multnomah County',
    '41051'
  ),
  (
    'ocd-division/country:us/state:or/county:washington',
    'ocd-division/country:us/state:or',
    'Washington County',
    '41067'
  ),
  (
    'ocd-division/country:us/state:or/county:multnomah/school_district:portland_sd_1j',
    'ocd-division/country:us/state:or/county:multnomah',
    'Portland School District 1J',
    '4110040'
  ),
  (
    'ocd-division/country:us/state:or/county:washington/school_district:beaverton_sd_48j',
    'ocd-division/country:us/state:or/county:washington',
    'Beaverton School District 48J',
    '4101920'
  );

INSERT INTO jurisdiction (
  id, division_id, name, classification, time_zone, url
) VALUES
  (
    'jurisdiction_01ma6fkvcjfddsa66mp89b6372',
    'ocd-division/country:us/state:or/county:multnomah/school_district:portland_sd_1j',
    'Portland Public Schools',
    'school_district',
    'America/Los_Angeles',
    'https://www.pps.net'
  ),
  (
    'jurisdiction_01ma6fkvcqf4stjpmn9e4495y7',
    'ocd-division/country:us/state:or/county:washington/school_district:beaverton_sd_48j',
    'Beaverton School District',
    'school_district',
    'America/Los_Angeles',
    'https://www.beaverton.k12.or.us'
  );

INSERT INTO body (id, jurisdiction_id, parent_id, name, classification) VALUES
  (
    'body_01ma6fkvcqe5crjac6cevb030m',
    'jurisdiction_01ma6fkvcjfddsa66mp89b6372',
    NULL,
    'Board of Education',
    'board'
  ),
  (
    'body_01ma6fkvcqevcsg1ycmdt9ewwd',
    'jurisdiction_01ma6fkvcqf4stjpmn9e4495y7',
    NULL,
    'School Board',
    'board'
  );

-- The same basis as NCSD's board: Public Meetings Law, and the school board
-- statute.
INSERT INTO body_legal_basis (
  body_id, subject_kind, legal_authority_id, note, verified_at
) VALUES
  (
    'body_01ma6fkvcqe5crjac6cevb030m',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    NULL,
    '2026-12-19'
  ),
  (
    'body_01ma6fkvcqe5crjac6cevb030m',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmxy4jwzavtz',
    NULL,
    '2026-12-19'
  ),
  (
    'body_01ma6fkvcqevcsg1ycmdt9ewwd',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    NULL,
    '2026-12-19'
  ),
  (
    'body_01ma6fkvcqevcsg1ycmdt9ewwd',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmxy4jwzavtz',
    NULL,
    '2026-12-19'
  );

-- Only the boards are mapped. PPS files its committees (Policy, Audit and
-- others) as BoardBook units, which the host skips unmapped. Beaverton has
-- no units and files Budget Committee meetings under the board, so a title
-- rule skips them, as for NCSD. Earliest dates are each listing's oldest
-- meeting (PPS July 2020, Beaverton January 2010).
INSERT INTO source (
  id, plugin_id, name, config, earliest_date, latest_date, expects_meetings,
  title_rules
) VALUES
  (
    'source_01ma6fkvcqenxswj9x9vem1vw3',
    'boardbook',
    'Portland Public Schools: BoardBook',
    '{"organization":915}',
    '2020-07-01',
    NULL,
    1,
    '[]'
  ),
  (
    'source_01ma6fkvcqf3584kazm9d4qm2d',
    'boardbook',
    'Beaverton School District: BoardBook',
    '{"organization":1443}',
    '2010-01-01',
    NULL,
    1,
    '[{"titleIncludes":"Budget Committee","bodyId":null}]'
  );

INSERT INTO source_body (source_id, scheme, value, body_id) VALUES
  (
    'source_01ma6fkvcqenxswj9x9vem1vw3',
    'boardbook:body',
    '915',
    'body_01ma6fkvcqe5crjac6cevb030m'
  ),
  (
    'source_01ma6fkvcqf3584kazm9d4qm2d',
    'boardbook:body',
    '1443',
    'body_01ma6fkvcqevcsg1ycmdt9ewwd'
  );

-- Routine runs cover only the recent window; these backfills read the rest
-- of each listing, newest first.
INSERT INTO source_backfill (id, source_id, range_from, range_to, cursor) VALUES
  (
    'source_backfill_01ma6fkvcqfkw96h8ce7pt0zh1',
    'source_01ma6fkvcqenxswj9x9vem1vw3',
    '2020-07-01',
    '2026-12-18',
    '2026-12-18'
  ),
  (
    'source_backfill_01ma6fkvcqfpgsa256yc0xqe0t',
    'source_01ma6fkvcqf3584kazm9d4qm2d',
    '2010-01-01',
    '2026-12-18',
    '2026-12-18'
  );
