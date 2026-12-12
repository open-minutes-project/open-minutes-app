-- Places, governments and the public bodies they convene (issue #14), per
-- docs/adr/0002, 0003, 0006 and 0007. Dates are ISO 8601 text and may be
-- partial ("1990", "1990-11"); timestamps are UTC ISO 8601 text.

-- A geographic area, keyed by its OCD division ID. Only divisions in use are
-- loaded, from opencivicdata/ocd-division-ids; we never mint our own.
CREATE TABLE division (
  id TEXT PRIMARY KEY NOT NULL CHECK (id LIKE 'ocd-division/%'),
  parent_id TEXT REFERENCES division (id),
  name TEXT NOT NULL,
  -- Census GEOID, when the Census has one (county 41005, place 4132050).
  census_geoid TEXT
) STRICT;

-- A government with authority over a division. Special districts run by
-- another government's board are their own jurisdictions (ADR 0003).
CREATE TABLE jurisdiction (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'jurisdiction_[0-7]*'),
  division_id TEXT NOT NULL REFERENCES division (id),
  name TEXT NOT NULL,
  classification TEXT NOT NULL CHECK (
    classification IN ('county', 'city', 'school_district', 'special_district')
  ),
  description TEXT,
  url TEXT,
  founding_date TEXT,
  dissolution_date TEXT,
  -- Platform- or jurisdiction-specific fields, keyed by plugin ID (ADR 0006).
  extras TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(extras) AND json_type(extras) = 'object'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX jurisdiction_division ON jurisdiction (division_id);

-- A group that holds meetings under open meeting law. Belongs to one
-- jurisdiction; members may sit on behalf of others (memberships, #16).
CREATE TABLE body (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'body_[0-7]*'),
  jurisdiction_id TEXT NOT NULL REFERENCES jurisdiction (id),
  -- A subcommittee's parent body.
  parent_id TEXT REFERENCES body (id) CHECK (parent_id <> id),
  -- The current name. Earlier names live in body_other_name.
  name TEXT NOT NULL,
  classification TEXT NOT NULL CHECK (
    classification IN (
      'council',
      'board',
      'commission',
      'committee',
      'subcommittee'
    )
  ),
  description TEXT,
  url TEXT,
  founding_date TEXT,
  dissolution_date TEXT,
  extras TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(extras) AND json_type(extras) = 'object'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX body_jurisdiction ON body (jurisdiction_id);

CREATE INDEX body_parent ON body (parent_id);

-- Former and alternate names (Popolo other_names). A rename moves the old
-- name here with the date it stopped being used.
CREATE TABLE body_other_name (
  id INTEGER PRIMARY KEY,
  body_id TEXT NOT NULL REFERENCES body (id),
  name TEXT NOT NULL,
  start_date TEXT,
  end_date TEXT,
  note TEXT
) STRICT;

CREATE INDEX body_other_name_body ON body_other_name (body_id);

-- Body-to-body lifecycle links: one body replaced by, or merged into, another.
CREATE TABLE body_relation (
  body_id TEXT NOT NULL REFERENCES body (id),
  kind TEXT NOT NULL CHECK (kind IN ('succeeded_by', 'merged_into')),
  other_body_id TEXT NOT NULL REFERENCES body (id),
  date TEXT,
  note TEXT,
  PRIMARY KEY (body_id, kind, other_body_id),
  CHECK (body_id <> other_body_id)
) STRICT;

CREATE INDEX body_relation_other ON body_relation (other_body_id);

-- A citable provision of law (ADR 0007), shared by every body in a state.
CREATE TABLE legal_authority (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'legal_authority_[0-7]*'),
  division_id TEXT NOT NULL REFERENCES division (id),
  -- Normalized, e.g. "ORS 192.660(2)(e)".
  citation TEXT NOT NULL,
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (
    kind IN (
      'open_meetings_act',
      'executive_session',
      'enabling',
      'recording',
      'retention'
    )
  ),
  source_url TEXT,
  effective_from TEXT,
  effective_to TEXT,
  amended_by TEXT,
  UNIQUE (division_id, citation)
) STRICT;

-- Why a body is subject to open meeting law, and so why it's tracked. Several
-- rows per body are normal (the act plus an enabling statute). A body with no
-- rows has no recorded basis yet.
CREATE TABLE body_legal_basis (
  id INTEGER PRIMARY KEY,
  body_id TEXT NOT NULL REFERENCES body (id),
  subject_kind TEXT NOT NULL CHECK (
    subject_kind IN (
      'governing_body',
      'advisory_body',
      'subcommittee',
      'acting_body',
      'declared'
    )
  ),
  legal_authority_id TEXT REFERENCES legal_authority (id),
  -- For an acting body: the body whose members sit as this one.
  acts_through_body_id TEXT REFERENCES body (id),
  valid_from TEXT,
  valid_to TEXT,
  evidence_url TEXT,
  note TEXT,
  -- Date someone last checked this against a primary source.
  verified_at TEXT,
  -- A basis cites a law, or at least points at the evidence (bylaws).
  CHECK (legal_authority_id IS NOT NULL OR evidence_url IS NOT NULL),
  CHECK (acts_through_body_id IS NULL OR acts_through_body_id <> body_id)
) STRICT;

CREATE INDEX body_legal_basis_body ON body_legal_basis (body_id);

-- Who set a field, for fields not set by the record's owning source (ADR
-- 0006). Plugins never write here; the host does when it upserts. A human edit
-- sets `locked`, and the importer then stores what it would have written in
-- `pending_value` for review instead of overwriting.
CREATE TABLE field_provenance (
  -- Any record's TypeID; its prefix names the table.
  record_id TEXT NOT NULL,
  field TEXT NOT NULL,
  set_by TEXT NOT NULL CHECK (set_by IN ('plugin', 'user', 'moderator')),
  -- The source's TypeID for a plugin, the user's ID otherwise.
  setter_id TEXT NOT NULL,
  set_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  locked INTEGER NOT NULL DEFAULT 0 CHECK (locked IN (0, 1)),
  -- JSON of the value the importer skipped because the field was locked.
  pending_value TEXT CHECK (pending_value IS NULL OR json_valid(pending_value)),
  pending_at TEXT,
  PRIMARY KEY (record_id, field)
) STRICT;

-- Seed: the initial bodies from LOCAL_BODIES.md. Division IDs and GEOIDs are
-- from ocd-division-ids (identifiers/country-us.csv), checked 2026-12-12.
INSERT INTO division (id, parent_id, name, census_geoid) VALUES
  ('ocd-division/country:us', NULL, 'United States', NULL),
  ('ocd-division/country:us/state:or', 'ocd-division/country:us', 'Oregon', '41'),
  (
    'ocd-division/country:us/state:or/county:clackamas',
    'ocd-division/country:us/state:or',
    'Clackamas County',
    '41005'
  ),
  (
    'ocd-division/country:us/state:or/place:happy_valley',
    'ocd-division/country:us/state:or',
    'Happy Valley',
    '4132050'
  ),
  (
    'ocd-division/country:us/state:or/county:clackamas/school_district:north_clackamas_sd_12',
    'ocd-division/country:us/state:or/county:clackamas',
    'North Clackamas School District 12',
    '4108830'
  );

INSERT INTO jurisdiction (
  id, division_id, name, classification, description, url, founding_date
) VALUES
  (
    'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe',
    'ocd-division/country:us/state:or/county:clackamas',
    'Clackamas County',
    'county',
    NULL,
    'https://www.clackamas.us',
    NULL
  ),
  (
    'jurisdiction_01m9nvzyrnf25txmr6kw4dbmwt',
    'ocd-division/country:us/state:or/county:clackamas',
    'Housing Authority of Clackamas County',
    'special_district',
    'A housing authority whose board is the Board of County Commissioners.',
    'https://www.clackamas.us/housingauthority',
    NULL
  ),
  (
    'jurisdiction_01m9nvzyrnf25txmrdaz5xs23j',
    'ocd-division/country:us/state:or/county:clackamas',
    'North Clackamas Parks and Recreation District',
    'special_district',
    'A county service district governed by the Board of County Commissioners.',
    'https://ncprd.org',
    '1990'
  ),
  (
    'jurisdiction_01m9nvzyrnf25txmrqd4texcc9',
    'ocd-division/country:us/state:or/county:clackamas',
    'Water Environment Services',
    'special_district',
    'A sewer and surface water agency governed by the Board of County Commissioners.',
    'https://www.clackamas.us/wes',
    NULL
  ),
  (
    'jurisdiction_01m9nvzyrnf25txmrzxhw4x8wk',
    'ocd-division/country:us/state:or/place:happy_valley',
    'City of Happy Valley',
    'city',
    NULL,
    'https://www.happyvalleyor.gov',
    NULL
  ),
  (
    'jurisdiction_01m9nvzyrnf25txms3sp1df1ya',
    'ocd-division/country:us/state:or/place:happy_valley',
    'Happy Valley Urban Renewal Agency',
    'special_district',
    'An urban renewal agency whose board is the Happy Valley City Council.',
    NULL,
    NULL
  ),
  (
    'jurisdiction_01m9nvzyrnf25txmsddt6hycpa',
    'ocd-division/country:us/state:or/county:clackamas/school_district:north_clackamas_sd_12',
    'North Clackamas School District',
    'school_district',
    NULL,
    'https://www.nclack.k12.or.us',
    NULL
  );

INSERT INTO body (
  id, jurisdiction_id, parent_id, name, classification, description, url
) VALUES
  (
    'body_01m9nvzyrnf25txmsjrdjbrec4',
    'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe',
    NULL,
    'Board of County Commissioners',
    'board',
    'The county''s governing body. Holds business meetings, policy sessions, and land use hearings, and sits as the board of the Housing Authority, NCPRD and WES.',
    NULL
  ),
  (
    'body_01m9nvzyrnf25txmswqc4cgag2',
    'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe',
    NULL,
    'Clackamas County Coordinating Committee (C4)',
    'committee',
    'County, city and special district officials coordinating on regional issues.',
    NULL
  ),
  (
    'body_01m9nvzyrnf25txmt2sdg2fxjy',
    'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe',
    'body_01m9nvzyrnf25txmswqc4cgag2',
    'C4 Metro Subcommittee',
    'subcommittee',
    NULL,
    NULL
  ),
  (
    'body_01m9nvzyrnf25txmtaj79548ze',
    'jurisdiction_01m9nvzyrnf25txmr6kw4dbmwt',
    NULL,
    'Housing Authority Board of Commissioners',
    'board',
    'The Board of County Commissioners sitting as the Housing Authority''s board. Its business is part of Board of County Commissioners meetings.',
    'https://www.clackamas.us/housingauthority/housing-authority-of-clackamas-county-board'
  ),
  (
    'body_01m9nvzyrnf25txmtjp6wyk7nx',
    'jurisdiction_01m9nvzyrnf25txmrdaz5xs23j',
    NULL,
    'NCPRD Board of Directors',
    'board',
    'The Board of County Commissioners sitting as the district''s governing body.',
    'https://ncprd.org/public-meetings'
  ),
  (
    'body_01m9nvzyrnf25txmtyh202t3j0',
    'jurisdiction_01m9nvzyrnf25txmrqd4texcc9',
    NULL,
    'WES Board of Directors',
    'board',
    'The Board of County Commissioners sitting as the governing body of Water Environment Services.',
    NULL
  ),
  (
    'body_01m9nvzyrnf25txmv53yycr8b6',
    'jurisdiction_01m9nvzyrnf25txmrzxhw4x8wk',
    NULL,
    'City Council',
    'council',
    NULL,
    NULL
  ),
  (
    'body_01m9nvzyrnf25txmvetq8zmkp0',
    'jurisdiction_01m9nvzyrnf25txmrzxhw4x8wk',
    NULL,
    'Planning Commission',
    'commission',
    NULL,
    NULL
  ),
  (
    'body_01m9nvzyrnf25txmvpk6b1n0gw',
    'jurisdiction_01m9nvzyrnf25txms3sp1df1ya',
    NULL,
    'Urban Renewal Agency Board',
    'board',
    'The Happy Valley City Council sitting as the agency''s board.',
    NULL
  ),
  (
    'body_01m9nvzyrnf25txmvrys5agerp',
    'jurisdiction_01m9nvzyrnf25txmsddt6hycpa',
    NULL,
    'School Board',
    'board',
    NULL,
    'https://www.nclack.k12.or.us/about-ncsd/school-board/school-board-meeting-dates-and-format'
  );

-- From docs/research/oregon-public-meetings-law.md.
INSERT INTO legal_authority (
  id, division_id, citation, label, kind, source_url
) VALUES
  (
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    'ocd-division/country:us/state:or',
    'ORS 192.610(5)',
    'Public Meetings Law: definition of a governing body',
    'open_meetings_act',
    'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html'
  ),
  (
    'legal_authority_01m9nvzyrnf25txmwp6d9ttaz9',
    'ocd-division/country:us/state:or',
    'ORS 456.095(1)(b)',
    'Housing authority powers exercised by the county governing body',
    'enabling',
    'https://www.oregonlegislature.gov/bills_laws/ors/ors456.html'
  ),
  (
    'legal_authority_01m9nvzyrnf25txmwrj02722mv',
    'ocd-division/country:us/state:or',
    'ORS 451.485',
    'County board is the governing body of a county service district',
    'enabling',
    'https://www.oregonlegislature.gov/bills_laws/ors/ors451.html'
  ),
  (
    'legal_authority_01m9nvzyrnf25txmx1hpy46fqr',
    'ocd-division/country:us/state:or',
    'ORS chapter 190',
    'Intergovernmental entities',
    'enabling',
    'https://www.oregonlegislature.gov/bills_laws/ors/ors190.html'
  ),
  (
    'legal_authority_01m9nvzyrnf25txmx8e9af3bnh',
    'ocd-division/country:us/state:or',
    'ORS 227.020',
    'City planning commissions',
    'enabling',
    'https://www.oregonlegislature.gov/bills_laws/ors/ors227.html'
  ),
  (
    'legal_authority_01m9nvzyrnf25txmxqsy0ef47e',
    'ocd-division/country:us/state:or',
    'ORS 457.045(3)',
    'City governing body acting as the urban renewal agency',
    'enabling',
    'https://www.oregonlegislature.gov/bills_laws/ors/ors457.html'
  ),
  (
    'legal_authority_01m9nvzyrnf25txmxy4jwzavtz',
    'ocd-division/country:us/state:or',
    'ORS 332.045',
    'School board meetings follow Public Meetings Law notice',
    'enabling',
    'https://www.oregonlegislature.gov/bills_laws/ors/ors332.html'
  );

INSERT INTO body_legal_basis (
  body_id,
  subject_kind,
  legal_authority_id,
  acts_through_body_id,
  evidence_url,
  note,
  verified_at
) VALUES
  -- Board of County Commissioners
  (
    'body_01m9nvzyrnf25txmsjrdjbrec4',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    NULL,
    NULL,
    NULL,
    '2026-12-12'
  ),
  -- C4 and its subcommittees: public meetings by their own bylaws.
  (
    'body_01m9nvzyrnf25txmswqc4cgag2',
    'declared',
    NULL,
    NULL,
    'https://www.clackamas.us/c4/bylaws',
    'Bylaws section 5A: C-4 and subcommittee meetings are public meetings under Oregon''s Public Meetings Law.',
    '2026-12-12'
  ),
  (
    'body_01m9nvzyrnf25txmt2sdg2fxjy',
    'declared',
    NULL,
    NULL,
    'https://www.clackamas.us/c4/bylaws',
    'Bylaws section 5A covers C-4 subcommittees.',
    '2026-12-12'
  ),
  -- Housing Authority
  (
    'body_01m9nvzyrnf25txmtaj79548ze',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    NULL,
    NULL,
    NULL,
    '2026-12-12'
  ),
  (
    'body_01m9nvzyrnf25txmtaj79548ze',
    'acting_body',
    'legal_authority_01m9nvzyrnf25txmwp6d9ttaz9',
    'body_01m9nvzyrnf25txmsjrdjbrec4',
    'https://www.clackamas.us/housingauthority/housing-authority-of-clackamas-county-board',
    'The county says its meetings are Board of County Commissioners meetings. The resolution choosing ORS 456.095(1)(b) was not read.',
    '2026-12-12'
  ),
  -- NCPRD
  (
    'body_01m9nvzyrnf25txmtjp6wyk7nx',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    NULL,
    NULL,
    NULL,
    '2026-12-12'
  ),
  (
    'body_01m9nvzyrnf25txmtjp6wyk7nx',
    'acting_body',
    'legal_authority_01m9nvzyrnf25txmwrj02722mv',
    'body_01m9nvzyrnf25txmsjrdjbrec4',
    'https://ncprd.org/about-the-district',
    'The formation order (that the district is under ORS chapter 451) was not read.',
    '2026-12-12'
  ),
  -- WES
  (
    'body_01m9nvzyrnf25txmtyh202t3j0',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    NULL,
    NULL,
    NULL,
    '2026-12-12'
  ),
  (
    'body_01m9nvzyrnf25txmtyh202t3j0',
    'acting_body',
    'legal_authority_01m9nvzyrnf25txmx1hpy46fqr',
    'body_01m9nvzyrnf25txmsjrdjbrec4',
    'https://docs.clackamas.us/documents/drupal/56a0be4b-41ab-46d5-884b-46f154592399',
    'County board order of 2026-01-22 acting as the WES governing body.',
    '2026-12-12'
  ),
  -- Happy Valley City Council
  (
    'body_01m9nvzyrnf25txmv53yycr8b6',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    NULL,
    NULL,
    NULL,
    '2026-12-12'
  ),
  -- Happy Valley Planning Commission
  (
    'body_01m9nvzyrnf25txmvetq8zmkp0',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    NULL,
    NULL,
    NULL,
    '2026-12-12'
  ),
  (
    'body_01m9nvzyrnf25txmvetq8zmkp0',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmx8e9af3bnh',
    NULL,
    NULL,
    'The city''s planning commission code was not read.',
    '2026-12-12'
  ),
  -- Happy Valley Urban Renewal Agency
  (
    'body_01m9nvzyrnf25txmvpk6b1n0gw',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    NULL,
    NULL,
    NULL,
    '2026-12-12'
  ),
  (
    'body_01m9nvzyrnf25txmvpk6b1n0gw',
    'acting_body',
    'legal_authority_01m9nvzyrnf25txmxqsy0ef47e',
    'body_01m9nvzyrnf25txmv53yycr8b6',
    'https://happyvalleyor.community.highbond.com',
    'The portal lists the same five members for the council and the agency. The agency ordinance was not read.',
    '2026-12-12'
  ),
  -- North Clackamas School District Board
  (
    'body_01m9nvzyrnf25txmvrys5agerp',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    NULL,
    NULL,
    NULL,
    '2026-12-12'
  ),
  (
    'body_01m9nvzyrnf25txmvrys5agerp',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmxy4jwzavtz',
    NULL,
    NULL,
    'Inferred to be a common school district, not confirmed from a district or ODE source.',
    '2026-12-12'
  );
