-- Meetings, agenda items, matters and artifacts (issue #15), per
-- docs/adr/0003, 0004, 0005 and 0008. Timestamps are UTC ISO 8601 text.

-- One convening at one time and place. A joint session is one meeting with
-- several bodies (meeting_body). A past meeting stays `scheduled` until a
-- source or an artifact shows it was held.
CREATE TABLE meeting (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'meeting_[0-7]*'),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (
    status IN ('scheduled', 'held', 'cancelled', 'rescheduled')
  ),
  -- The replacement meeting, when a rescheduled one's new date is known.
  rescheduled_to_id TEXT REFERENCES meeting (id) CHECK (
    rescheduled_to_id IS NULL
    OR (status = 'rescheduled' AND rescheduled_to_id <> id)
  ),
  start_at TEXT NOT NULL CHECK (
    start_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*Z'
  ),
  end_at TEXT CHECK (end_at IS NULL OR end_at >= start_at),
  -- IANA time zone of the place, used to show local times.
  time_zone TEXT NOT NULL,
  location TEXT,
  -- An executive (closed) session. The authorities it cites are in
  -- meeting_closed_authority.
  closed INTEGER NOT NULL DEFAULT 0 CHECK (closed IN (0, 1)),
  -- The meeting's page on the publisher's site.
  url TEXT,
  extras TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(extras) AND json_type(extras) = 'object'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX meeting_start ON meeting (start_at);

-- The bodies convened. Position 0 is the convening body; the rest sit jointly.
CREATE TABLE meeting_body (
  meeting_id TEXT NOT NULL REFERENCES meeting (id) ON DELETE CASCADE,
  body_id TEXT NOT NULL REFERENCES body (id),
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (meeting_id, body_id)
) STRICT;

CREATE INDEX meeting_body_body ON meeting_body (body_id, meeting_id);

-- Authorities a closed session cites. `cited_text` keeps the agenda's words;
-- a citation that matches no known authority stays as text for review.
CREATE TABLE meeting_closed_authority (
  id INTEGER PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meeting (id) ON DELETE CASCADE,
  legal_authority_id TEXT REFERENCES legal_authority (id),
  cited_text TEXT NOT NULL
) STRICT;

CREATE INDEX meeting_closed_authority_meeting ON meeting_closed_authority (
  meeting_id
);

-- A subject that comes before bodies across meetings. Created only from a
-- durable reference (file or ordinance number), held in external_identifier.
CREATE TABLE matter (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'matter_[0-7]*'),
  title TEXT NOT NULL,
  classification TEXT CHECK (
    classification IS NULL
    OR classification IN (
      'ordinance',
      'resolution',
      'land_use',
      'contract',
      'other'
    )
  ),
  description TEXT,
  extras TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(extras) AND json_type(extras) = 'object'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- One entry on one meeting's agenda. Sections are items too; their entries
-- point at them through parent_id.
CREATE TABLE agenda_item (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'agenda_item_[0-7]*'),
  meeting_id TEXT NOT NULL REFERENCES meeting (id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES agenda_item (id) CHECK (parent_id <> id),
  -- The body acting on it in a joint session, when not the convening body.
  body_id TEXT REFERENCES body (id),
  matter_id TEXT REFERENCES matter (id),
  -- Order within the whole agenda, for sorting.
  position INTEGER NOT NULL,
  -- The agenda's own label, such as "VI.C.2" or "5.b".
  number TEXT,
  title TEXT NOT NULL,
  description TEXT,
  extras TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(extras) AND json_type(extras) = 'object'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX agenda_item_meeting ON agenda_item (meeting_id, position);

CREATE INDEX agenda_item_matter ON agenda_item (matter_id);

-- One published record of a meeting, of one type. Minutes are one artifact
-- whose versions move from draft to approved (ADR 0004).
CREATE TABLE artifact (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'artifact_[0-7]*'),
  meeting_id TEXT NOT NULL REFERENCES meeting (id) ON DELETE CASCADE,
  -- A staff report or attachment belongs to an agenda item.
  agenda_item_id TEXT REFERENCES agenda_item (id),
  -- A joint session's separate agenda or minutes for one body.
  body_id TEXT REFERENCES body (id),
  type TEXT NOT NULL CHECK (
    type IN (
      'agenda',
      'packet',
      'minutes',
      'attachment',
      'video',
      'audio',
      'transcript'
    )
  ),
  -- The publisher's own label, such as "Draft minutes" or a file name.
  title TEXT,
  -- Orders several artifacts of one type, such as a recording in two parts.
  sequence INTEGER NOT NULL DEFAULT 1,
  -- Transcripts only: never show machine text as a government record.
  origin TEXT CHECK (
    origin IS NULL OR origin IN ('official', 'platform_captions', 'machine')
  ),
  extras TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(extras) AND json_type(extras) = 'object'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((type = 'transcript') = (origin IS NOT NULL))
) STRICT;

CREATE INDEX artifact_meeting ON artifact (meeting_id, type, sequence);

CREATE INDEX artifact_agenda_item ON artifact (agenda_item_id);

-- One retrieved state of an artifact. A retrieval with a new hash or URL adds
-- a row; rows are never changed or deleted (enforced by the triggers below),
-- except to record where the cached copy was stored.
CREATE TABLE artifact_version (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'artifact_version_[0-7]*'),
  artifact_id TEXT NOT NULL REFERENCES artifact (id),
  source_url TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  media_type TEXT,
  byte_size INTEGER CHECK (byte_size IS NULL OR byte_size >= 0),
  -- SHA-256 of the bytes, lowercase hex. Null for video, which isn't stored.
  content_hash TEXT CHECK (
    content_hash IS NULL
    OR (length(content_hash) = 64 AND NOT content_hash GLOB '*[^0-9a-f]*')
  ),
  -- R2 key of the cached copy, once there is one (#21).
  r2_key TEXT,
  -- Minutes only.
  stage TEXT CHECK (stage IS NULL OR stage IN ('draft', 'approved')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX artifact_version_artifact ON artifact_version (
  artifact_id,
  retrieved_at
);

CREATE TRIGGER artifact_version_no_update
BEFORE UPDATE OF artifact_id,
source_url,
retrieved_at,
media_type,
byte_size,
content_hash,
stage ON artifact_version
BEGIN
  SELECT RAISE(ABORT, 'artifact versions are append-only');
END;

CREATE TRIGGER artifact_version_no_delete
BEFORE DELETE ON artifact_version
BEGIN
  SELECT RAISE(ABORT, 'artifact versions are append-only');
END;

-- How a source or standard refers to a record (ADR 0002): imports find
-- existing records through these instead of creating new ones.
CREATE TABLE external_identifier (
  scheme TEXT NOT NULL,
  value TEXT NOT NULL,
  -- Any record's TypeID; its prefix names the table.
  record_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (scheme, value)
) STRICT;

CREATE INDEX external_identifier_record ON external_identifier (record_id);

-- Executive session authorities, from docs/research/oregon-public-meetings-law.md.
-- The twelfth letter is stored lowercase: (2)(l), written "(L)" in the ORS.
INSERT INTO legal_authority (
  id, division_id, citation, label, kind, source_url, effective_from, amended_by
) VALUES
  ('legal_authority_01m9nx1hnwerev0p1d1frs2y8z', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(a)', 'Employment of an officer, employee or agent', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwej5r4dtfcyhqqn9k', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(b)', 'Discipline, dismissal or complaints against an officer or employee', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnweftvv35n93p1jbwm', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(c)', 'Public hospital medical staff', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnweqvttsm9303wnwza', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(d)', 'Deliberation with labor negotiators', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwf8wr3g9a16ec2zmr', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(e)', 'Real property transaction negotiations', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwfsktb9f5sranhzxn', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(f)', 'Records exempt from public inspection', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnweqv8c5y78fpeefzj', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(g)', 'Trade or commerce negotiations in competition with other states or nations', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwfrdrvwhgw09148b0', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(h)', 'Legal counsel on current or likely litigation', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwecwr9zkbk0e7m4qh', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(i)', 'Performance evaluation of the chief executive or an employee', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwebtsbxkjf4a54pjf', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(j)', 'Public investment negotiations (ORS chapter 293)', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwer4vbg5p3nb64rdm', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(k)', 'School safety and safety threats to a school', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwey8tzzb53s6derrt', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(l)', 'Health professional regulatory board investigations', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwe3qsfqqrxnkdyv6j', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(m)', 'State Landscape Architect Board investigations', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwfxy9ywe4re5bn31j', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(n)', 'Security programs for energy, utilities and telecommunications', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwfmsbdspw9fwvaeav', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(o)', 'Safety of members, staff and volunteers, and facility security', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', '2023-07-13', '2023 c.252 (HB 2806)'),
  ('legal_authority_01m9nx1hnwe80bbzdphyvv26fj', 'ocd-division/country:us/state:or', 'ORS 192.660(2)(p)', 'Cyber security infrastructure and threats', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', '2023-07-13', '2023 c.252 (HB 2806)'),
  ('legal_authority_01m9nx1hnweba8hp41tjggty4m', 'ocd-division/country:us/state:or', 'ORS 192.660(3)', 'Labor negotiations, when both sides request it', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwenss8gyj38gf6r31', 'ocd-division/country:us/state:or', 'ORS 332.061(1)(a)', 'School board: expulsion hearing for a minor student', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors332.html', NULL, NULL),
  ('legal_authority_01m9nx1hnwfe9984jh6afc6xhh', 'ocd-division/country:us/state:or', 'ORS 332.061(1)(b)', 'School board: a student''s confidential records', 'executive_session', 'https://www.oregonlegislature.gov/bills_laws/ors/ors332.html', NULL, NULL);

-- Names and file titles below are copied from the source as published.
-- cspell:disable
-- Seed: one real meeting, the Board of County Commissioners business meeting
-- of 2026-12-03, sitting jointly as the Housing Authority and WES boards.
-- Read from https://www.clackamas.us/meetings/bcc/business/2026-12-03 and its linked documents on 2026-12-12.
INSERT INTO meeting (id, title, status, start_at, time_zone, location, url) VALUES
  ('meeting_01m9nx1hnafqv8dves3c34zq0m', 'Business Meeting', 'held', '2026-12-03T18:00:00Z', 'America/Los_Angeles', '2051 Kaen Road #409, Oregon City', 'https://www.clackamas.us/meetings/bcc/business/2026-12-03');

INSERT INTO meeting_body (meeting_id, body_id, position) VALUES
  ('meeting_01m9nx1hnafqv8dves3c34zq0m', 'body_01m9nvzyrnf25txmsjrdjbrec4', 0),
  ('meeting_01m9nx1hnafqv8dves3c34zq0m', 'body_01m9nvzyrnf25txmtaj79548ze', 1),
  ('meeting_01m9nx1hnafqv8dves3c34zq0m', 'body_01m9nvzyrnf25txmtyh202t3j0', 2);

INSERT INTO matter (id, title, classification) VALUES
  ('matter_01m9nx1hnvecnrz9fah2539kxc', 'Zone change, File No. Z0155-26', 'land_use'),
  ('matter_01m9nx1hnveqmaevbmf1t0seaq', 'Ordinance ZDO-294: Comprehensive Plan and Zoning and Development Ordinance amendments', 'ordinance');

INSERT INTO agenda_item (
  id, meeting_id, parent_id, body_id, matter_id, position, number, title, description
) VALUES
  ('agenda_item_01m9nx1hnpfe4rgrfx0n7bt037', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, NULL, NULL, 1, NULL, 'CALL TO ORDER', NULL),
  ('agenda_item_01m9nx1hnpevpbe0zk595ddefj', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnpfe4rgrfx0n7bt037', NULL, NULL, 2, NULL, 'Roll Call', NULL),
  ('agenda_item_01m9nx1hnpfe18zzq3r1tjq2hb', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnpfe4rgrfx0n7bt037', NULL, NULL, 3, NULL, 'Pledge of Allegiance', NULL),
  ('agenda_item_01m9nx1hnteh0tefa2dtyqz1vh', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, NULL, NULL, 4, 'I', 'PUBLIC COMMUNICATION', 'The Chair of the Board will call for statements from citizens regarding issues relating to County government. It is the intention that this portion of the agenda shall be limited to items of County business which are properly the object of Board consideration and may not be of a personal nature. Testimony is limited to three (3) minutes. Comments shall be respectful and courteous to all. Please note, the ideas expressed during public communication do not necessarily reflect the ideas or beliefs of Clackamas County or the Board of County Commissioners.'),
  ('agenda_item_01m9nx1hntfmba4tdrq0gwah3g', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, 'body_01m9nvzyrnf25txmtaj79548ze', NULL, 5, 'II', 'HOUSING AUTHORITY CONSENT AGENDA', 'The following Items are considered routine, and therefore will not be allotted individual discussion time on the agenda. Many of these items have been discussed by the Board in Work Sessions. The items on the Consent Agenda will be approved in one motion unless a Board member requests, before the vote on the motion, to have an item considered at its regular place on the agenda.'),
  ('agenda_item_01m9nx1hnte4ttxbr7gna77xmt', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hntfmba4tdrq0gwah3g', 'body_01m9nvzyrnf25txmtaj79548ze', NULL, 6, 'II.A', 'Approval of Amendment #1 to the Intergovernmental Agreement with Clackamas County for the Arbor Terrace Project. Amendment value is $100,000 and 1 year. Total agreement value is increased to $345,000 for 1 year and 9 months. Funding is through Federal Community Development Block Grant. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hntfxrv1y0emk5nst45', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, NULL, NULL, 7, 'III', 'PREVIOUSLY APPROVED LAND USE ISSUE', 'No public testimony on this item.'),
  ('agenda_item_01m9nx1hntet385g5kwa6bk548', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hntfxrv1y0emk5nst45', NULL, 'matter_01m9nx1hnvecnrz9fah2539kxc', 8, 'III.A', 'Adoption of a Previously Approved Zone Change in File No. Z0155-26. No fiscal impact. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hntes7t26y3hxhx0bqj', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, NULL, NULL, 9, 'IV', 'READING AND ADOPTION OF PREVIOUSLY APPROVED LAND USE ORDINANCE', 'No public testimony on this item.'),
  ('agenda_item_01m9nx1hnvekdvrh99pdrsext5', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hntes7t26y3hxhx0bqj', NULL, 'matter_01m9nx1hnveqmaevbmf1t0seaq', 10, 'IV.A', 'Adoption of Previously Approved Comprehensive Plan and Zoning and Development Ordinance Amendments in Ordinance ZDO-294. No fiscal impact. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvewnvhen8xqs2nxpm', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, NULL, NULL, 11, 'V', 'PUBLIC HEARINGS', 'The following items will be individually presented by County staff or other appropriate individuals. Persons appearing shall clearly identify themselves and the department or organization they represent. In addition, a synopsis of each item, together with a brief statement of the action being requested shall be made by those appearing on behalf of an agenda item.'),
  ('agenda_item_01m9nx1hnvfkz9vw097db3hpfn', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvewnvhen8xqs2nxpm', NULL, NULL, 12, 'V.A', 'Second Reading and Approval of an Ordinance for the Removal of Personnel Portions of County Code for Replacement with Employee Policies and Procedures. No fiscal impact. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvetn9ar0hfzyygdgs', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, NULL, NULL, 13, 'VI', 'CONSENT AGENDA', 'The following Items are considered routine, and therefore will not be allotted individual discussion time on the agenda. Many of these items have been discussed by the Board in Work Sessions. The items on the Consent Agenda will be approved in one motion unless a Board member requests, before the vote on the motion, to have an item considered at its regular place on the agenda.'),
  ('agenda_item_01m9nx1hnveyza8d4nfndzya22', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvetn9ar0hfzyygdgs', NULL, NULL, 14, 'VI.A', 'Elected Officials', NULL),
  ('agenda_item_01m9nx1hnvesv96kpnbpg2we02', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnveyza8d4nfndzya22', NULL, NULL, 15, 'VI.A.1', 'Approval of Previous Business Meeting Minutes – BCC', NULL),
  ('agenda_item_01m9nx1hnvesaabdzkp6m2vfd4', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnveyza8d4nfndzya22', NULL, NULL, 16, 'VI.A.2', 'Approval of Amendment #2 to a Goods & Services Contract with The Masters Touch LLC for Real and Personal Property tax statement printing and mailing, electronic tax statement delivery and electronic business Personal Property filing. Amendment Value is $933,000 for five years. Total Agreement Value is increased to $1,640,300 for 10 years. Funding is through budgeted County General Funds.', NULL),
  ('agenda_item_01m9nx1hnvezfbw2x0segbrz9y', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvetn9ar0hfzyygdgs', NULL, NULL, 17, 'VI.B', 'Transportation & Development', NULL),
  ('agenda_item_01m9nx1hnvevv8z86mqzn1xqx3', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvezfbw2x0segbrz9y', NULL, NULL, 18, 'VI.B.1', 'Approval of Amendment #1 to the Intergovernmental Agreement with Sunrise Water Authority for the 172nd Ave Improvements Project. Amendment has no fiscal impact. Total Agreement Value remains $1,257,100 for 4 years and 3 months. Funding is through Sunrise Water Authority. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnve7c95f25nztxjdjk', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvezfbw2x0segbrz9y', NULL, NULL, 19, 'VI.B.2', 'Approval of an Intergovernmental Agreement with the City of Portland for the Bull Run River Bridge Project. Total Agreement Value is $1,000,000 for 8 years. Funding is through the City of Portland. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnve7wvbza8255kmpa4', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvezfbw2x0segbrz9y', NULL, NULL, 20, 'VI.B.3', 'Approval of Amendment #2 to the Intergovernmental Agreement with the Clackamas County Fair Board for the Clackamas County Fair & Event Center Multiuse Building Project. Total Amendment Value is up to $1,495,082. Funding is through County-Allocated American Rescue Plan Act Funds and Lottery Dollars. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvfecrs52dqzvhwrcf', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvetn9ar0hfzyygdgs', NULL, NULL, 21, 'VI.C', 'Health, Housing & Human Services', NULL),
  ('agenda_item_01m9nx1hnvfqks4netk09srnbf', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfecrs52dqzvhwrcf', NULL, NULL, 22, 'VI.C.1', 'Approval of Amendment #14 to the Provider Participation Agreement with CareOregon, Inc. to update the payment schedule for outpatient mental health services at County Health Centers. Amendment Value is estimated to be $334,807.83 for 6 months. Total Agreement Value is increased to approximately $3,400,000 for 6.5 years. Funding is through CareOregon. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvec4vx6ygwfpa338h', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfecrs52dqzvhwrcf', NULL, NULL, 23, 'VI.C.2', 'Approval of Amendment #1 to the Intergovernmental Agreement with the Housing Authority of Clackamas County for the Arbor Terrace Project. Amendment value is $100,000 and 1 year. Total agreement value is increased to $345,000 for 1 year and 9 months. Funding through Federal Community Development Block Grants. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvfjwsxcbhb8gb7fce', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfecrs52dqzvhwrcf', NULL, NULL, 24, 'VI.C.3', 'Approval of Amendment #2 to a Grant Agreement with the Oregon Housing and Community Services Department for a Statewide Shelter Program. Amendment value is $0 and 3 months. Total grant value is $3,011,893.50 for 1 year and 6 months. Funding is through the Oregon Housing and Community Services Department. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvex4tv072hp9yng6b', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfecrs52dqzvhwrcf', NULL, NULL, 25, 'VI.C.4', 'Approval of Amendment #5 with AntFarm for the Molalla Resource Center Day Center Housing Supportive Services. Amendment Value is $477,085.22 and no additional time. Total Agreement Value is $2,017,610.02 for 37 months. Funding is through the Oregon Housing and Community Services Department. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnve3pvt7kr96vpa110', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfecrs52dqzvhwrcf', NULL, NULL, 26, 'VI.C.5', 'Approval of Amendment #2 to a Revenue Intergovernmental Agreement with Oregon Health & Science University for the Oregon Care Coordination Program. Total Amendment value is $38,979 and 1 year. Total value is $195,603 for 3 years. Funding through Oregon Health & Science University. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvepmt9jqpe0959btj', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfecrs52dqzvhwrcf', NULL, NULL, 27, 'VI.C.6', 'Approval of Amendment #2 to a Revenue Agreement with Trillium Community Health Plan, Inc. for Community-based Public Health Services. Amendment value is $150,000 and 1 year and 9 months. Total Contract Value is $300,000.00 for 4 years. Funding through Trillium Community Health Plan, Inc. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvf8t8ykpzvw8jhvzt', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfecrs52dqzvhwrcf', NULL, NULL, 28, 'VI.C.7', 'Approval of an Intergovernmental Grant Agreement with the Oregon Department of Human Services for Medicare Improvements for Patients and Providers Act services. Total Agreement Value is $12,915 for 1 year. Funding is through U.S. Department of Health and Human Services, with a match of $3,104 in budgeted County General Funds.', NULL),
  ('agenda_item_01m9nx1hnvf7wvvqdd5nkqtdbc', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfecrs52dqzvhwrcf', NULL, NULL, 29, 'VI.C.8', 'Approval of an Intergovernmental Grant Agreement with the Oregon Department of Human Services for non-medical transportation for Medicaid-eligible individuals. Total Agreement Value is $175,000 for 2 years. Funding is through the Oregon Department of Human Services. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvf6krbhm1zh8ztw6b', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfecrs52dqzvhwrcf', NULL, NULL, 30, 'VI.C.9', 'Approval of a Revenue Agreement with CareOregon, Inc. for the Primary Care Payment Model Program. Total estimated value is $1,000,000 for 1 Year. Funding is through CareOregon, Inc. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvf2prsy8n9f517xc1', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvetn9ar0hfzyygdgs', NULL, NULL, 31, 'VI.D', 'Technology Services', NULL),
  ('agenda_item_01m9nx1hnvez9sqy0zcvtz73g1', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvf2prsy8n9f517xc1', NULL, NULL, 32, 'VI.D.1', 'Approval of a Board Order authorizing issuance of a Purchase Order with Dell Marketing LP for Microsoft Enterprise Software and Licensing. Total Agreement Value is $5,825,581.50 for 3 years. Funding is through departmental cost allocation and direct departmental billing, which may include a small portion of budgeted County General Funds.', NULL),
  ('agenda_item_01m9nx1hnvfjw9x1qpxpfs2gpg', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, 'body_01m9nvzyrnf25txmtyh202t3j0', NULL, 33, 'VII', 'WATER ENVIRONMENT SERVICES CONSENT AGENDA', 'The following Items are considered routine, and therefore will not be allotted individual discussion time on the agenda. Many of these items have been discussed by the Board in Work Sessions. The items on the Consent Agenda will be approved in one motion unless a Board member requests, before the vote on the motion, to have an item considered at its regular place on the agenda.'),
  ('agenda_item_01m9nx1hnved79qcngx0dckvg5', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfjw9x1qpxpfs2gpg', 'body_01m9nvzyrnf25txmtyh202t3j0', NULL, 34, 'VII.A', 'Approval of Amendment #3 to a Construction Manager/General Contractor Agreement with Slayden Constructors, Inc. authorizing the second Early Work Package of the Tri-City Water Resource Recovery Facility Influent Pump Station Expansion Project. Amendment value is $2,950,949.72, Total Contract Value is increased to $4,172,137.26. Funding through WES Sanitary Sewer Construction Funds. No County General Funds are involved.', NULL),
  ('agenda_item_01m9nx1hnvexgaqdqt3n7bz1pv', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, NULL, NULL, 35, 'VIII', 'COUNTY ADMINISTRATOR UPDATE', NULL),
  ('agenda_item_01m9nx1hnvewstrqvgjwss6cf9', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, NULL, NULL, 36, 'IX', 'COMMISSIONER COMMUNICATION', NULL);

INSERT INTO artifact (id, meeting_id, agenda_item_id, type, title) VALUES
  ('artifact_01m9nx1hnvejab2d87z7h9tr6r', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, 'agenda', 'Agenda'),
  ('artifact_01m9nx1hnvf8s8xy546w3hs1z5', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, 'minutes', 'Draft minutes'),
  ('artifact_01m9nx1hnvfgv93rjbz3mqda7p', 'meeting_01m9nx1hnafqv8dves3c34zq0m', NULL, 'video', 'Video'),
  ('artifact_01m9nx1hnvfmk8z6ex27zs986q', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnte4ttxbr7gna77xmt', 'attachment', 'HACC #1 #12301 IGA Amendment #1 ClackCo.pdf'),
  ('artifact_01m9nx1hnvf8r9dsggs2e4q84r', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hntet385g5kwa6bk548', 'attachment', 'Land Use Issue #1 - 2026.12.03 Z0155-26.pdf'),
  ('artifact_01m9nx1hnvefxs1yy2nn1vgrs5', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvekdvrh99pdrsext5', 'attachment', 'Land Use Ordinance #1 - 2026.12.03 ZDO-294.pdf'),
  ('artifact_01m9nx1hnvftm86dean8gq50ay', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfkz9vw097db3hpfn', 'attachment', 'PH #1 - Ordinance 10-2026, Personnel Policies and Procedures.pdf'),
  ('artifact_01m9nx1hnvfhwtspsqxpc9d09v', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvesaabdzkp6m2vfd4', 'attachment', 'Elected #2 - Amendment #2 - Masters Touch - Assessor.pdf'),
  ('artifact_01m9nx1hnvet1r2qqh2hsw0f8y', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvevv8z86mqzn1xqx3', 'attachment', 'DTD #1- COMBINED-172nd SWA IGA Amendment_accessible.pdf'),
  ('artifact_01m9nx1hnveevrqdgh7tvp8yfs', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnve7c95f25nztxjdjk', 'attachment', 'DTD #2 - COMBINED - Bull_Run_Bridge_PWB IGA_accessible.pdf'),
  ('artifact_01m9nx1hnvf41v7dtv25w7tphj', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnve7wvbza8255kmpa4', 'attachment', 'DTD #3 - COMBINED Clack Co Fair IGA Amendment #2_accessible.pdf'),
  ('artifact_01m9nx1hnvfzk91chn14a8jnv2', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfqks4netk09srnbf', 'attachment', 'H3S #1 HCCareOregon9683-14_Unsigned.pdf'),
  ('artifact_01m9nx1hnvf70rmp0zftrhj54g', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvec4vx6ygwfpa338h', 'attachment', 'H3S #2 HCDD 12301 IGA Amendment1 Final 10.21.26rev2.pdf'),
  ('artifact_01m9nx1hnve5qsh71ers3pn6ps', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvfjwsxcbhb8gb7fce', 'attachment', 'H3S #3 HCDD 9171 AMD2_CCSD_.pdf'),
  ('artifact_01m9nx1hnve9rvdezsffrsqxez', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvex4tv072hp9yng6b', 'attachment', 'H3S #4 HCDD Antfarm 11636-04.pdf'),
  ('artifact_01m9nx1hnvf8pbwkj6k6g1qqg3', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnve3pvt7kr96vpa110', 'attachment', 'H3S #5 PHOregonHealthSciencesUniversity11969.pdf'),
  ('artifact_01m9nx1hnved3tmtwp2ksm3zr6', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvepmt9jqpe0959btj', 'attachment', 'H3S #6 PH TrilliumCommunityHealthPlanInc11905_02-Final.pdf'),
  ('artifact_01m9nx1hnve2btyry0fm8sd9qa', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvf8t8ykpzvw8jhvzt', 'attachment', 'H3S #7 -SS-Lifecycle_Fund 240_ SHIBA MIPPA PY27 - signed by finance  H3S.pdf'),
  ('artifact_01m9nx1hnvf34b8p505z77m267', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvf7wvvqdd5nkqtdbc', 'attachment', 'H3S #8 -SS-Lifecycle_Fund 240_T-19 Medicaid Non-Medical rides_FY27 - SSD Signed - signed.pdf'),
  ('artifact_01m9nx1hnvfybtt5xayzyxtw0w', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvf6krbhm1zh8ztw6b', 'attachment', 'H3S #9 CareOregon Staff Report - 12774 - PCPM.pdf'),
  ('artifact_01m9nx1hnve1kawdgxrgyhmpf8', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnvez9sqy0zcvtz73g1', 'attachment', 'TS #1 Dell Microsoft Enterprise 3YRS.pdf'),
  ('artifact_01m9nx1hnve0dahe94205z4n5t', 'meeting_01m9nx1hnafqv8dves3c34zq0m', 'agenda_item_01m9nx1hnved79qcngx0dckvg5', 'attachment', 'WES #1 - A3 C1801_Slayden_IPS_accessible.pdf');

INSERT INTO artifact_version (
  id, artifact_id, source_url, retrieved_at, media_type, byte_size, content_hash, stage
) VALUES
  ('artifact_version_01m9nx1hnvf9evjj7zx6k30zdj', 'artifact_01m9nx1hnvejab2d87z7h9tr6r', 'https://www.clackamas.us/meetings/bcc/business/2026-12-03#agenda', '2026-12-12T19:50:00Z', 'text/html', 13715, '2a813cd5f6d50fe8c110e815f4cf1ba4201634fb2f852b745aaddfa72d7aa24a', NULL),
  ('artifact_version_01m9nx1hnveb1tqehagc73jc23', 'artifact_01m9nx1hnvf8s8xy546w3hs1z5', 'https://www.clackamas.us/meetings/bcc/business/2026-12-03#minutes', '2026-12-12T19:50:00Z', 'text/html', 18044, '5c99453c10ab4391507a997b68f7f806e54271d452a251f6be6ff404aa0e136f', 'draft'),
  ('artifact_version_01m9nx1hnvfscve28e2jm16mjf', 'artifact_01m9nx1hnvfgv93rjbz3mqda7p', 'https://youtu.be/WihTFpJ9XLA', '2026-12-12T19:50:00Z', NULL, NULL, NULL, NULL),
  ('artifact_version_01m9nx1hnvfm0brw0b4xf1c39s', 'artifact_01m9nx1hnvfmk8z6ex27zs986q', 'https://docs.clackamas.us/documents/drupal/aed214f6-93a8-479e-b4e3-1e847cf82404', '2026-12-12T19:51:32Z', 'application/pdf', 920641, 'b4bbf348848abe065f6889141fdc2471a3575d0e3c23dc9d5dd777f6a4756be2', NULL),
  ('artifact_version_01m9nx1hnvf06ayqx3ztrbr0r9', 'artifact_01m9nx1hnvf8r9dsggs2e4q84r', 'https://docs.clackamas.us/documents/drupal/ce01ba4b-69b2-4355-8bb5-c7dd88242bc7', '2026-12-12T19:51:34Z', 'application/pdf', 1027069, 'c7464ab21fe2e9ba525200b50eaadbd72e374787edd3c87877c407ccb467ca11', NULL),
  ('artifact_version_01m9nx1hnvfrcvpjn4z3dmz2ty', 'artifact_01m9nx1hnvefxs1yy2nn1vgrs5', 'https://docs.clackamas.us/documents/drupal/4ae8100a-7923-4e08-9241-9222bc3fe012', '2026-12-12T19:51:35Z', 'application/pdf', 17900756, '332ea14bd28753bde71e8fa294b6ab2b1ea5d1f8bb82212143259cac99d2876e', NULL),
  ('artifact_version_01m9nx1hnvexdty7cs7mf7r103', 'artifact_01m9nx1hnvftm86dean8gq50ay', 'https://docs.clackamas.us/documents/drupal/0a3900cf-4574-4f6f-9115-616b9ab44fe3', '2026-12-12T19:51:43Z', 'application/pdf', 2147548, 'eceb1da711092e1b726e2d433b28d764532a7c6c9d35211400b85c6b206c31ca', NULL),
  ('artifact_version_01m9nx1hnvfbk9fxykgz44kfp5', 'artifact_01m9nx1hnvfhwtspsqxpc9d09v', 'https://docs.clackamas.us/documents/drupal/6c124d45-3ae1-490d-9644-4607cb5b477e', '2026-12-12T19:51:45Z', 'application/pdf', 844302, '1d423a0bf7f46d2ee616236b0e31277f3de99ad9fa1284c9afe80efcb051cb6b', NULL),
  ('artifact_version_01m9nx1hnvf6jbw8s7emzzje9m', 'artifact_01m9nx1hnvet1r2qqh2hsw0f8y', 'https://docs.clackamas.us/documents/drupal/1d7e4295-ea78-4b03-9e0e-92dc0b78d083', '2026-12-12T19:51:46Z', 'application/pdf', 1392929, '637a72281530e438a0814327b26483b6a90946d343369e35b05e8657e8229d52', NULL),
  ('artifact_version_01m9nx1hnve7es8w2qyhatyspr', 'artifact_01m9nx1hnveevrqdgh7tvp8yfs', 'https://docs.clackamas.us/documents/drupal/1b1759f6-c570-4e6f-8141-de72d2ab397a', '2026-12-12T19:51:48Z', 'application/pdf', 545817, 'a1a44dc2a7aa5186c20576d25f404ac9e98be33d930d900484922f1f47563863', NULL),
  ('artifact_version_01m9nx1hnveta8wnz3zk6m0p7b', 'artifact_01m9nx1hnvf41v7dtv25w7tphj', 'https://docs.clackamas.us/documents/drupal/3d8b2334-497b-4013-bf51-c66824c881f7', '2026-12-12T19:51:50Z', 'application/pdf', 697820, '3e8ad3c7d9fc17b05464db3f2f29a187bd74af4cfad3ca1d14b54d155e2137d9', NULL),
  ('artifact_version_01m9nx1hnve17afprxrz51w28c', 'artifact_01m9nx1hnvfzk91chn14a8jnv2', 'https://docs.clackamas.us/documents/drupal/9c1f551a-1257-40cf-8ded-eb893fc1869c', '2026-12-12T19:51:52Z', 'application/pdf', 596416, '9833a56efcf15d33aaea2312bdf38b4f25781d2a250f2d03cf4cbe635365bf3e', NULL),
  ('artifact_version_01m9nx1hnvenf8tx2dear5k17p', 'artifact_01m9nx1hnvf70rmp0zftrhj54g', 'https://docs.clackamas.us/documents/drupal/e4b2fc05-093b-45e9-880e-ced656260362', '2026-12-12T19:51:53Z', 'application/pdf', 926436, '16b6d0d9b74146b59cf48993479bac230c96eb9bd3422bd907602b8d741f5b80', NULL),
  ('artifact_version_01m9nx1hnveja92k8388fnt4nn', 'artifact_01m9nx1hnve5qsh71ers3pn6ps', 'https://docs.clackamas.us/documents/drupal/eb84cb1e-3e46-4352-86f2-fb0651cd03f3', '2026-12-12T19:51:55Z', 'application/pdf', 945801, '74333e58fbe068adb349934bc8550b8721adb156609ccad7412726ea0281efc7', NULL),
  ('artifact_version_01m9nx1hnwfn59zfrka0erg31b', 'artifact_01m9nx1hnve9rvdezsffrsqxez', 'https://docs.clackamas.us/documents/drupal/215c9d9f-8e20-412f-a2be-fbd735014961', '2026-12-12T19:51:57Z', 'application/pdf', 4072338, 'aea9577d12b7365839faaa46a6a47b5125cc6f4247c00f60069ec7025df16b91', NULL),
  ('artifact_version_01m9nx1hnwfxnszb1xx8r974wh', 'artifact_01m9nx1hnvf8pbwkj6k6g1qqg3', 'https://docs.clackamas.us/documents/drupal/a5c4fcaf-2a56-45cf-af0d-1ac063bd9958', '2026-12-12T19:52:01Z', 'application/pdf', 2750313, '53b8d79f764022a65c875281eb283f4bb1b976f35c07b41776e45dd7401dfe6e', NULL),
  ('artifact_version_01m9nx1hnwf3893annmf9x84n1', 'artifact_01m9nx1hnved3tmtwp2ksm3zr6', 'https://docs.clackamas.us/documents/drupal/f3843ab6-8c9b-4ab9-be07-971306915cb9', '2026-12-12T19:52:03Z', 'application/pdf', 15172689, '9e87335c0110b7d778f62090a0ddc34b4123e090faee18a2a7273bcf8b121643', NULL),
  ('artifact_version_01m9nx1hnwep9rxcmzyr0mmd6n', 'artifact_01m9nx1hnve2btyry0fm8sd9qa', 'https://docs.clackamas.us/documents/drupal/2c75aa2c-0bcf-455e-881c-74a25f3ebf63', '2026-12-12T19:52:07Z', 'application/pdf', 1752707, '12ce0a55b3b4869247fe287a6f27ec0f18f490915c5ad9968695e527cfc1382b', NULL),
  ('artifact_version_01m9nx1hnwe80btavqjtgeay54', 'artifact_01m9nx1hnvf34b8p505z77m267', 'https://docs.clackamas.us/documents/drupal/1c416415-f4a9-496f-88d3-c459add29ec8', '2026-12-12T19:52:09Z', 'application/pdf', 1780063, 'c6ccfbb49b3cd1e18cdc856afb075c8ebea51c47c8f1eb6b300abb1608450a9a', NULL),
  ('artifact_version_01m9nx1hnwfhkbvjw5rg8cwt1m', 'artifact_01m9nx1hnvfybtt5xayzyxtw0w', 'https://docs.clackamas.us/documents/drupal/3b4bc754-893f-4140-846e-883651d3c7f7', '2026-12-12T19:52:11Z', 'application/pdf', 942721, '92f0d4967ae0b6b7daa911a0381879cfdccea5afaab0b9ecd488da080cd7ee05', NULL),
  ('artifact_version_01m9nx1hnwe1ya36ayeqmdbhg0', 'artifact_01m9nx1hnve1kawdgxrgyhmpf8', 'https://docs.clackamas.us/documents/drupal/348968b3-4aef-428a-8bbf-2efdee9dce45', '2026-12-12T19:52:12Z', 'application/pdf', 1757319, '6b4dff63c0659fb7d43e8eaff96e704cb4869dc691eabd653a5f59dff3495277', NULL),
  ('artifact_version_01m9nx1hnwfr9sn1evrafa54xg', 'artifact_01m9nx1hnve0dahe94205z4n5t', 'https://docs.clackamas.us/documents/drupal/dc944a20-37dc-40c0-85aa-f9a52249ffd9', '2026-12-12T19:52:14Z', 'application/pdf', 10327183, '4fc69304cf2170fb424fb96258c331432855c57b5d459175ed253c8e1900e5a2', NULL);

INSERT INTO external_identifier (scheme, value, record_id) VALUES
  ('clackamas-county:meeting', '/meetings/bcc/business/2026-12-03', 'meeting_01m9nx1hnafqv8dves3c34zq0m'),
  ('clackamas-county:land-use-file', 'Z0155-26', 'matter_01m9nx1hnvecnrz9fah2539kxc'),
  ('clackamas-county:ordinance', 'ZDO-294', 'matter_01m9nx1hnveqmaevbmf1t0seaq'),
  ('clackamas-county:document', 'aed214f6-93a8-479e-b4e3-1e847cf82404', 'artifact_01m9nx1hnvfmk8z6ex27zs986q'),
  ('clackamas-county:document', 'ce01ba4b-69b2-4355-8bb5-c7dd88242bc7', 'artifact_01m9nx1hnvf8r9dsggs2e4q84r'),
  ('clackamas-county:document', '4ae8100a-7923-4e08-9241-9222bc3fe012', 'artifact_01m9nx1hnvefxs1yy2nn1vgrs5'),
  ('clackamas-county:document', '0a3900cf-4574-4f6f-9115-616b9ab44fe3', 'artifact_01m9nx1hnvftm86dean8gq50ay'),
  ('clackamas-county:document', '6c124d45-3ae1-490d-9644-4607cb5b477e', 'artifact_01m9nx1hnvfhwtspsqxpc9d09v'),
  ('clackamas-county:document', '1d7e4295-ea78-4b03-9e0e-92dc0b78d083', 'artifact_01m9nx1hnvet1r2qqh2hsw0f8y'),
  ('clackamas-county:document', '1b1759f6-c570-4e6f-8141-de72d2ab397a', 'artifact_01m9nx1hnveevrqdgh7tvp8yfs'),
  ('clackamas-county:document', '3d8b2334-497b-4013-bf51-c66824c881f7', 'artifact_01m9nx1hnvf41v7dtv25w7tphj'),
  ('clackamas-county:document', '9c1f551a-1257-40cf-8ded-eb893fc1869c', 'artifact_01m9nx1hnvfzk91chn14a8jnv2'),
  ('clackamas-county:document', 'e4b2fc05-093b-45e9-880e-ced656260362', 'artifact_01m9nx1hnvf70rmp0zftrhj54g'),
  ('clackamas-county:document', 'eb84cb1e-3e46-4352-86f2-fb0651cd03f3', 'artifact_01m9nx1hnve5qsh71ers3pn6ps'),
  ('clackamas-county:document', '215c9d9f-8e20-412f-a2be-fbd735014961', 'artifact_01m9nx1hnve9rvdezsffrsqxez'),
  ('clackamas-county:document', 'a5c4fcaf-2a56-45cf-af0d-1ac063bd9958', 'artifact_01m9nx1hnvf8pbwkj6k6g1qqg3'),
  ('clackamas-county:document', 'f3843ab6-8c9b-4ab9-be07-971306915cb9', 'artifact_01m9nx1hnved3tmtwp2ksm3zr6'),
  ('clackamas-county:document', '2c75aa2c-0bcf-455e-881c-74a25f3ebf63', 'artifact_01m9nx1hnve2btyry0fm8sd9qa'),
  ('clackamas-county:document', '1c416415-f4a9-496f-88d3-c459add29ec8', 'artifact_01m9nx1hnvf34b8p505z77m267'),
  ('clackamas-county:document', '3b4bc754-893f-4140-846e-883651d3c7f7', 'artifact_01m9nx1hnvfybtt5xayzyxtw0w'),
  ('clackamas-county:document', '348968b3-4aef-428a-8bbf-2efdee9dce45', 'artifact_01m9nx1hnve1kawdgxrgyhmpf8'),
  ('clackamas-county:document', 'dc944a20-37dc-40c0-85aa-f9a52249ffd9', 'artifact_01m9nx1hnve0dahe94205z4n5t');

