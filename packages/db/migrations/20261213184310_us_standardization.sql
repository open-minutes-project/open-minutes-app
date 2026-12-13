-- Ready for public bodies anywhere in the US
-- (docs/research/us-wide-standardization.md, phase 1).

-- Platform plugins now qualify record identifiers with their tenant, since a
-- portal's meeting 123 is not another portal's (recordScheme in the SDK).
-- Rewrite the identifiers already stored for the one BoardBook organization
-- and the one Diligent portal in use. Body schemes live in source_body and
-- are mapped per source, so they keep their names.
UPDATE external_identifier
SET scheme = 'boardbook:1564:' || substr(scheme, length('boardbook:') + 1)
WHERE scheme IN ('boardbook:meeting', 'boardbook:agenda-item');

UPDATE external_identifier
SET scheme = 'diligent-community:happyvalleyor.community.highbond.com:'
  || substr(scheme, length('diligent-community:') + 1)
WHERE scheme IN (
  'diligent-community:meeting',
  'diligent-community:library-meeting',
  'diligent-community:agenda-heading',
  'diligent-community:agenda-item'
);

-- Jurisdictions gain the kinds of government found across the US, and their
-- own time zone, which plugins and the site use instead of assuming Pacific
-- time. "city" covers every municipality (cities, towns, villages, boroughs);
-- "township" is the civil township of the Midwest and Northeast; "regional"
-- is a council of governments or a regional government such as Metro.
-- SQLite can't change a CHECK, so the table is rebuilt. Foreign keys to it
-- are checked at the end of the migration, once the new table has its name.
PRAGMA defer_foreign_keys = on;

CREATE TABLE jurisdiction_new (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'jurisdiction_[0-7]*'),
  division_id TEXT NOT NULL REFERENCES division (id),
  name TEXT NOT NULL,
  classification TEXT NOT NULL CHECK (
    classification IN (
      'state',
      'county',
      'city',
      'township',
      'school_district',
      'special_district',
      'regional',
      'tribal'
    )
  ),
  -- IANA zone of the government's seat; its meetings default to it.
  time_zone TEXT NOT NULL,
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

-- Every jurisdiction so far is in Oregon west of the Cascades.
INSERT INTO jurisdiction_new (
  id, division_id, name, classification, time_zone, description, url,
  founding_date, dissolution_date, extras, created_at, updated_at
)
SELECT
  id, division_id, name, classification, 'America/Los_Angeles', description,
  url, founding_date, dissolution_date, extras, created_at, updated_at
FROM jurisdiction;

DROP TABLE jurisdiction;

ALTER TABLE jurisdiction_new RENAME TO jurisdiction;

CREATE INDEX jurisdiction_division ON jurisdiction (division_id);

PRAGMA defer_foreign_keys = off;
