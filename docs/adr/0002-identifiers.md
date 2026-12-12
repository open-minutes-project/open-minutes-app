# Identifiers: OCD division IDs for places, TypeIDs for everything else

Places are keyed by **OCD division ID** (e.g.
`ocd-division/country:us/state:or/county:clackamas`), with the **Census GEOID**
stored alongside when one exists (`41005`). OCD IDs cover places the Census
doesn't (other countries, council districts, school districts by name), are
human-readable, and are still maintained; GEOIDs are kept for joining Census
data. We only load the divisions we use, from the `ocd-division-ids` CSVs, and
never mint our own `ocd-division/` IDs.

Every other record gets an app-minted, immutable
[TypeID](https://github.com/jetify-com/typeid): a type prefix plus a UUIDv7 in
Crockford base32, e.g. `meeting_01jf4ky0dqe8xvd2ysdc8mvn3b`. Prefixes:
`jurisdiction`, `body`, `meeting`, `agenda_item`, `matter`, `artifact`,
`artifact_version`, `person`, `membership`, `source`, `import_run`,
`raw_payload`, `press_item`, `press_link`. IDs are stored as `TEXT` primary
keys, appear in public URLs and the future API, and are never reused or derived
from other fields. Human-friendly slugs may be added to URLs, but lookups use
the ID and redirect to the canonical URL.

How a source refers to a record (a Clackamas meeting URL path, a Legistar
`EventId`, an OCD jurisdiction ID) is an **external identifier**: a
`(scheme, value) → record` row, Popolo's `identifiers` as a table. Imports find
existing records through these, so a corrected start time or title updates the
record instead of creating a new one.

## Considered Options

- **IDs derived from content** (City Scrapers: spider + start time + title;
  Council Data Project: hash of body + start time): deterministic, but a
  correction changes the ID and breaks URLs and links.
- **Integer autoincrement**: short, but leaks counts, collides when merging
  databases, and needs the database to mint the ID before a plugin's output can
  reference it.
- **Plain UUIDv4/ULID**: works, but untyped IDs make logs, URLs and mixed link
  tables (press links) harder to read and check. TypeIDs are UUIDv7 and sort by
  creation time, which keeps SQLite indexes compact.
- **OCD IDs for all records** (`ocd-event/<uuid>`): ties our identity to a
  frozen spec; we can still export them.
