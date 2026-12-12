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

Details, URL patterns and API shapes:
[docs/research/initial-body-sources.md](docs/research/initial-body-sources.md#city-of-happy-valley-3).

- The new platform is **Diligent Community** (formerly iCompass / CivicWeb) at
  `happyvalleyor.community.highbond.com`. It's a vendor platform, so use a
  vendor plugin (e.g. `plugins/source-diligent-community`).
- It has an unauthenticated JSON API:
  `/Services/MeetingsService.svc/meetings?from=…&to=…&loadall=true` lists
  meetings, and `/meetings/{id}/meetingDocuments` lists the agenda (structured
  HTML), agenda packet (PDF) and minutes (PDF). Meeting records start
  2025-08-19.
- The "old site" no longer hosts records. The 2024 to 2025-07-15 agenda packets
  and minutes were moved into the same portal's Document Library (flat PDFs,
  listed by `/api/documents`). No overlap with the new records. Nothing before
  2024 was found online.
- So one plugin covers both periods, with a second, simpler path for the
  Document Library PDFs.
- Council meets the first and third Tuesdays (work session 6 pm, regular session
  7 pm).
- Executive sessions are an agenda section that cites the statute, e.g.
  "Executive Session Pursuant to ORS 192.660(2)(e) & ORS 192.660(2)(f)". The
  city's WordPress calendar repeats it, but that site blocks cloud requests, so
  parse the agenda instead.
- Recordings are Zoom cloud links at the end of the minutes, marked "not a
  permanent link". Links from 2025 are already dead. Cache recordings as soon as
  minutes appear. No YouTube.

### North Clackamas School District

Details:
[docs/research/initial-body-sources.md](docs/research/initial-body-sources.md#north-clackamas-school-district-4).

- Board meetings are on **BoardBook Premier** (Sparq Data Solutions),
  organization 1564: `meetings.boardbook.org/Public/Organization/1564`. A vendor
  plugin (e.g. `plugins/source-boardbook`) would serve other districts too.
- No API or feed. One listing page holds every meeting since 2015-08-27 (297
  meetings), with stable meeting IDs. Per meeting: agenda (HTML), agenda packet
  (one PDF), minutes (PDF, draft then final), attachments, and translated
  agendas under "Extras".
- Executive sessions are separate meetings whose agenda cites ORS 192.660.
- Recordings stream to the district YouTube channel; BoardBook links the
  channel, not each video, so match by date in the video title. Videos go back
  to July 2020 and have YouTube automatic captions. The district's Cablecast
  site has no board meetings.

## Existing coverage

Checked 2026-12-12; details in
[docs/research/initial-body-sources.md](docs/research/initial-body-sources.md#existing-coverage-5).

- **DistrictView** (LocalView's school board companion, CC0) has 138 NCSD board
  meeting videos with auto-caption transcripts, 2020-07 to 2026-06. Usable as a
  cross-check and caption backfill; it lags about six months.
- **Civic Band**, **LocalView** and **Council Data Project** have nothing for
  Clackamas County, Happy Valley or NCSD.
- **Agenda Watch** needs a verified-newsroom login to see coverage, so it's
  unchecked. It's unlikely to cover these bodies (its scraper doesn't support
  their platforms), and its terms forbid automated extraction anyway.

## Milestones

1. Clackamas County plugin (current site)
2. Happy Valley and North Clackamas School District plugins
3. Clackamas County archive backfill (pre-redesign parser)

## Open questions

- What does Oregon's Public Meetings Law require for notice, minutes, and
  recordings, and which local bodies are subject to it?
- Which other cities and special districts in the county to add next, and which
  platforms they use?
