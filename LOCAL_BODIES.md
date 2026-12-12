# Local Bodies

The first public bodies to track, and what's known about their sources. See
[PLAN.md](PLAN.md) for the overall plan.

## Initial bodies

- **Clackamas County, Oregon**: Board of County Commissioners (business meetings
  and policy sessions), C4 (Clackamas County Coordinating Committee), and bodies
  that meet jointly with the Board (e.g. Housing Authority, North Clackamas
  Parks and Recreation District, Water Environment Services)
- **City of Happy Valley**: City Council, Planning Commission, Urban Renewal
  Agency
- **North Clackamas School District**: Board meetings

## What's known about the sources

Verify before building.

### Clackamas County

- Runs a custom site, not a vendor platform, so it needs its own plugin (e.g.
  `plugins/source-clackamas-county`).
- Meeting pages use date-based URLs (e.g. `/meetings/bcc/business/2025-09-11`),
  which make a natural dedup key.
- Listings paginate with `?page=N`.
- Documents live on `docs.clackamas.us` at UUID URLs, which say nothing about
  the file, so store content hashes.
- Pages from before the site redesign use a different layout and need a second
  parser. Archives go back to about 2010; which artifact types exist varies by
  year (early years: packets and video; agendas and minutes from about 2014).
- Policy sessions are the Board's working sessions, archived on video, with no
  public comment.
- One session can convene several bodies (Board, Housing Authority, Parks
  District, Water Environment Services): the reason meetings and bodies are
  many-to-many in the data model.
- C4 includes county commissioners and city officials, so it belongs to the
  county without fitting neatly under it.
- Meetings stream on the county's YouTube channel. One business meeting video
  was taken down by YouTube and re-hosted by the county: a reason to check links
  and cache early.
- At least one Board meeting video is mirrored on the Internet Archive;
  completeness unknown.

### City of Happy Valley

- Moved to a new meeting platform; pre-2025 records are on the old site. That's
  two sources for the same bodies.
- New platform not yet identified. It determines which plugin to use.
- Council meets the first and third Tuesdays (work session 6 pm, regular session
  7 pm).
- Calendar entries tag executive sessions with the Oregon statute that
  authorizes them.

### North Clackamas School District

- Board meeting platform unknown.

## Existing coverage

No existing project found so far covers any of these bodies. Earlier searches
couldn't query Civic Band, LocalView, Council Data Project, or Agenda Watch
directly, so check each.

## Milestones

1. Clackamas County plugin (current site)
2. Happy Valley and North Clackamas School District plugins
3. Clackamas County archive backfill (pre-redesign parser)

## Open questions

- Which platform does Happy Valley's new meeting site use?
- Which platform does North Clackamas School District use for board meetings?
- Do Civic Band, LocalView, Council Data Project, or Agenda Watch already hold
  data for these bodies?
- What does Oregon's Public Meetings Law require for notice, minutes, and
  recordings, and which local bodies are subject to it?
- Which other cities and special districts in the county to add next, and which
  platforms they use?
