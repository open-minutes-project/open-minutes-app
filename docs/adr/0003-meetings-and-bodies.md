# Meetings and bodies are many-to-many; status keeps reschedules and unknowns

A **Meeting** is one convening at one time and place, linked to one or more
**Bodies** through a `meeting_body` join. A Clackamas Board of County
Commissioners session that also sits as the Housing Authority board is one
meeting with two bodies, not two meetings, because it shares one notice, one
recording and one set of minutes. Where a joint session has a separate agenda or
acts for one body, that artifact or agenda item names the body. Every meeting
has at least one body. OCD (participants) and Popolo (one `organization_id`)
don't model this, and Council Data Project requires exactly one body per event.

Bodies belong to one **Jurisdiction** (the government that convenes them) and
optionally a parent body, but members can sit **on behalf of** another
jurisdiction (Popolo `on_behalf_of`), which is how C4 belongs to the county
while seating city officials. The special districts run by the county board
(Housing Authority, NCPRD, WES) are their own jurisdictions, whose division is
the county's. Bodies follow Popolo's lifecycle: `founding_date`,
`dissolution_date`, dated other names for renames, plus body-to-body
`succeeded_by` / `merged_into` relations.

Meeting status is one of:

- `scheduled`: announced and not known to have happened
- `held`: a source says so, or an artifact proves it (minutes, a recording)
- `cancelled`
- `rescheduled`: moved; links to the replacement meeting when known

A past meeting is never marked `held` by the clock alone. It stays `scheduled`,
and the UI shows it as "no record it was held", so gaps stay visible. Closed
(executive) sessions are a `closed` flag plus the legal authority cited (e.g.
`ORS 192.660(2)(e)`), separate from status. Meetings store a UTC start, an
optional end, and the IANA time zone of the place.

## Considered Options

- **One meeting per body, with a "joint with" link**: duplicates artifacts and
  makes coverage double-count one session.
- **OCD/City Scrapers statuses** (`tentative`, `confirmed`, `passed`,
  `cancelled`): `passed` is inferred from the clock, which hides missing
  records, and reschedules collapse into `cancelled` and lose the new date.
