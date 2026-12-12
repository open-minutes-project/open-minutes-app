-- Artifact rules for the coverage view (issue #24), per ADR 0009 and the
-- proposal in docs/research/oregon-public-meetings-law.md, section 3.

-- Which artifacts a meeting should have, by when, and why. A rule covers all
-- bodies in a division (when the body has a recorded legal basis there) or
-- one body. It's met when any one of its artifact types is present.
CREATE TABLE artifact_rule (
  id INTEGER PRIMARY KEY,
  division_id TEXT REFERENCES division (id),
  body_id TEXT REFERENCES body (id),
  -- Only bodies of this kind of jurisdiction, such as school districts.
  jurisdiction_classification TEXT CHECK (
    jurisdiction_classification IS NULL
    OR jurisdiction_classification IN (
      'county',
      'city',
      'school_district',
      'special_district'
    )
  ),
  -- JSON array of artifact types, such as ["minutes", "audio", "video"].
  artifact_types TEXT NOT NULL CHECK (
    json_valid(artifact_types)
    AND json_type(artifact_types) = 'array'
    AND json_array_length(artifact_types) > 0
  ),
  -- required: by law. expected: the body's own practice. voluntary: shown
  -- when present, never a gap.
  level TEXT NOT NULL CHECK (level IN ('required', 'expected', 'voluntary')),
  -- Days after the meeting starts that it's due; 0 means before the meeting.
  -- Null means no deadline the app can check.
  due_days INTEGER CHECK (due_days IS NULL OR due_days >= 0),
  -- 1 when the rule requires posting online, not only availability.
  online INTEGER NOT NULL DEFAULT 0 CHECK (online IN (0, 1)),
  legal_authority_id TEXT REFERENCES legal_authority (id),
  evidence_url TEXT,
  note TEXT,
  -- Meeting dates the rule applies to, inclusive; null for open-ended.
  valid_from TEXT,
  valid_to TEXT,
  CHECK ((division_id IS NULL) <> (body_id IS NULL)),
  -- Required rules cite a law.
  CHECK (level <> 'required' OR legal_authority_id IS NOT NULL),
  CHECK (
    legal_authority_id IS NOT NULL
    OR evidence_url IS NOT NULL
    OR level = 'voluntary'
  )
) STRICT;

CREATE INDEX artifact_rule_division ON artifact_rule (division_id);

CREATE INDEX artifact_rule_body ON artifact_rule (body_id);

INSERT INTO legal_authority (
  id, division_id, citation, label, kind, source_url, effective_from,
  amended_by
) VALUES
  (
    'legal_authority_01m9p16wfzfmaaq7faz4jfzptw',
    'ocd-division/country:us/state:or',
    'ORS 192.640',
    'Public notice of meetings, with a list of principal subjects',
    'open_meetings_act',
    'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html',
    NULL,
    NULL
  ),
  (
    'legal_authority_01m9p16wk2f36v2yv2exyhrwfx',
    'ocd-division/country:us/state:or',
    'ORS 192.650',
    'Minutes or a sound, video or digital recording of all meetings',
    'recording',
    'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html',
    NULL,
    NULL
  ),
  (
    'legal_authority_01m9p16wpme7j8pyvgc7r9b03n',
    'ocd-division/country:us/state:or',
    'ORS 192.655',
    'School and college boards post video of meetings within seven days',
    'recording',
    'https://www.oregonlegislature.gov/bills_laws/ors/ors192.html',
    '2025-01-01',
    '2024 c.47 (SB 1502), 2025 c.244 (SB 1109)'
  );

-- Oregon's rules for every body with a recorded legal basis. Due days for
-- minutes and recordings follow the Attorney General's manual's reading of
-- "a reasonable time" (21 days and 7 days); they're soft deadlines.
INSERT INTO artifact_rule (
  division_id, jurisdiction_classification, artifact_types, level, due_days,
  online, legal_authority_id, note, valid_from
) VALUES
  (
    'ocd-division/country:us/state:or',
    NULL,
    '["agenda"]',
    'required',
    0,
    0,
    'legal_authority_01m9p16wfzfmaaq7faz4jfzptw',
    'Notice must list the principal subjects. An agenda is the usual evidence. The law does not require posting it online.',
    NULL
  ),
  (
    'ocd-division/country:us/state:or',
    NULL,
    '["minutes", "audio", "video"]',
    'required',
    21,
    0,
    'legal_authority_01m9p16wk2f36v2yv2exyhrwfx',
    'Either minutes or a recording satisfies the law, available on request within a reasonable time. Posting online is not required.',
    NULL
  ),
  (
    'ocd-division/country:us/state:or',
    'school_district',
    '["video", "audio"]',
    'required',
    7,
    1,
    'legal_authority_01m9p16wpme7j8pyvgc7r9b03n',
    'Video posted on the board''s website or social media within seven days. Audio is allowed without broadband.',
    '2025-01-01'
  );
