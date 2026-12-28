# 0024: No law citations of our own

## Context

ADR 0008 recorded why each body's meetings are public as citations of law, and
ADR 0009 let those laws mark a missing record "required by law". Only Oregon's
citations were ever checked against the official text. The other states' came
from secondary sources, and a place added in one of them showed an unchecked
citation. Laws change, nothing here notices when they do, and no dependable
source could update them automatically.

## Decision

- Hunter decided on 2026-12-28 to remove every open meetings law citation, both
  Oregon's and the unchecked ones. This supersedes ADR 0008 and the rules in
  ADR 0009.
- `packages/legal` keeps each state's name, codes, division IDs and time zone.
- Coverage judges every held meeting by one expectation: an agenda and packet
  before it, minutes within 21 days and a recording within 7. "Missing" still
  means "not found online".
- A closed session keeps what its agenda cites, in the agenda's own words, as
  plain text. That is part of the record, not our claim about the law.
- The `legal_authority`, `body_legal_basis` and `artifact_rule` tables, and the
  `legal_authority_id` column of `meeting_closed_authority`, stay for now with
  their data. The Worker being replaced reads them until a deploy finishes. A
  later migration can drop them.

## Consequences

- The site no longer says why a body's meetings are public, or which missing
  records the law requires.
- Body pages no longer say that another body's members meet as it, such as a
  city council sitting as its urban renewal agency. That was only recorded as
  part of the legal basis.
- Deciding whether a body belongs on the site is still a judgment made when it's
  added (PLAN.md), but the reason isn't stored.
