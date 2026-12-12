# Borrow Open Civic Data and Popolo vocabulary, not their schema

We name entities and fields after Open Civic Data (OCD) and Popolo where they
have a concept (Division, Jurisdiction, Organization as **Body**, Event as
**Meeting**, Person, Membership, `identifiers`, `sources`, `extras`,
`on_behalf_of`, `founding_date`/`dissolution_date`), but we don't store data in
their nested JSON shape or use their ID scheme for our own records. OCD's specs
have been frozen since about 2014, its agenda items, documents and media are
untyped, unversioned child arrays without identity, and its rule of one
jurisdiction per division doesn't fit special districts run by a county board.
Mapping each entity to OCD/Popolo is in
[docs/research/prior-art-data-models.md](../research/prior-art-data-models.md),
so a future OCD/Popolo export can be written from that table.

## Considered Options

- **Adopt OCD wholesale** (as Councilmatic does via its Django models): free
  compatibility, but would need extensions for nearly every goal in PLAN.md
  (artifact typing and versions, provenance, joint sessions, coverage).
- **Invent a model**: loses shared vocabulary with City Scrapers, Councilmatic
  and other civic data, and the chance of an easy export.
