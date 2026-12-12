# Provenance is per record with per-field exceptions; extras are namespaced JSON

Every imported record stores the **Source** that owns it and the last
**ImportRun** and **RawPayload** that wrote it. A `field_provenance` table holds
rows only for fields set by someone other than the owning source: another source
(Happy Valley's old and new sites both describing one meeting), or a person.
Each row records the field, who set it (`plugin`, `user`, `moderator`, plus the
source or user ID), when, and a `locked` flag. A human edit sets `locked`; the
importer skips locked fields and records the value it would have written, so
conflicts can be reviewed. Plugins never write provenance; the host does, when
it upserts their output.

Platform- or jurisdiction-specific fields go in an `extras` JSON object (OCD's
`extras`) on jurisdictions, bodies, meetings, agenda items, artifacts, people
and memberships. Top-level keys are the plugin ID (`{"legistar": {...}}`), so
two sources can't collide. Extras aren't searched or indexed. A field is
promoted to a real column once three or more sources fill it. External IDs go in
the identifiers table, not extras.

## Considered Options

- **A provenance row for every field of every record**: complete, but multiplies
  row count several times over in D1 while almost every field comes from one
  plugin.
- **`*_set_by` columns per field**: doubles every table's width and needs a
  migration for each new field.
- **Record-level provenance only**: can't protect a human edit or merge two
  sources, both named in PLAN.md.
