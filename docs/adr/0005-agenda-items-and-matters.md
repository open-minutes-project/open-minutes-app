# Agenda items are per meeting; recurring subjects are Matters

An **AgendaItem** is one entry on one meeting's agenda, with its own stable ID,
its position (`order` like OCD's `"5.b"`), title, description, and optionally
the body acting on it in a joint session. Items that recur across meetings (a
land-use application heard three times, a budget adopted over several sessions)
link to a shared **Matter**, which keeps one ID for its whole life. This is how
PLAN.md's "stable agenda item IDs" is met: the matter is the stable thing, and
decision tracking will later hang motions and votes off agenda items and matters
without a migration.

A plugin only creates or links a matter when the source gives a durable
reference (a Legistar matter ID, a file or ordinance number), recorded as an
external identifier. Matters are never guessed from similar titles; linking by
hand can come later. Agenda items are matched across re-imports of the same
meeting by external identifier, or by position and normalized title when the
source has none, so a revised agenda updates items instead of replacing them.

## Considered Options

- **One agenda item ID shared across meetings** (Council Data Project's reusable
  MinutesItem): blurs "what happened at this meeting" with "the subject over
  time", and per-meeting facts (position, outcome) need a second table anyway.
- **No matter until decision tracking**: adding identity to existing items later
  means a backfill migration and broken links.
