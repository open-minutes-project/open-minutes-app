-- Which counties each ZIP code is in, for the home page's meetings near the
-- visitor. Loaded with the national directory, whose county codes it uses.
CREATE TABLE zip_county (
  zip TEXT NOT NULL,
  state TEXT NOT NULL,
  county_fips TEXT NOT NULL,
  -- The fraction of the ZIP in this county: of its land, or in Connecticut
  -- of its people.
  share REAL NOT NULL CHECK (share BETWEEN 0 AND 1),
  PRIMARY KEY (zip, state, county_fips)
) STRICT, WITHOUT ROWID;

-- Names as people write them. The directory's are capitals without a kind,
-- and leave out counties with no government to list.
CREATE TABLE county (
  state TEXT NOT NULL,
  county_fips TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (state, county_fips)
) STRICT, WITHOUT ROWID;
