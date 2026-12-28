# 0022: No lists of members

## Context

The site stored people and their seats on bodies (`person`, `membership`), shown
as "Current members" on a body's page and as a page for each person. Only the
Clackamas County board ever had any: five people, entered by hand. Nothing
imported or updated them. Finding members for bodies across the country can't be
done consistently, and a stale list misinforms readers.

## Decision

- Hunter decided on 2026-12-27 not to keep lists of members. The member table,
  the people pages, their entries in the sitemap and the stored records are
  removed. Old links to a person answer "not found".
- Press items link to meetings, agenda items and bodies, no longer to people.
- Speaker names (ADR 0021) don't need a person's record. A name and title are
  stored with the speaker.
- The empty `person` and `membership` tables, and the unused `person_id`
  columns, stay for now. The Worker being replaced reads them until a deploy
  finishes. A later migration can drop them.

## Consequences

- The site no longer says who sits on a body. Its page still links to the
  official website, which does.
- Bringing people pages back would need a dependable source for members.
