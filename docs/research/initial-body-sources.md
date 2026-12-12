# Sources for Happy Valley and North Clackamas School District, and existing coverage

<!-- cspell:ignore Czbqv zayd -->

Research for issues #3, #4 and #5. The summary and the decisions that follow
from it are in [LOCAL_BODIES.md](../../LOCAL_BODIES.md).

Checked 2026-12-12 by requesting each site directly from a cloud machine, unless
a note says otherwise. URLs with `{…}` are patterns.

## City of Happy Valley (#3)

### Summary

| Source                                      | Platform                                          | Covers                    | Bodies in scope                        |
| ------------------------------------------- | ------------------------------------------------- | ------------------------- | -------------------------------------- |
| Meetings portal                             | Diligent Community (formerly iCompass / CivicWeb) | 2025-08-19 onward         | City Council, Planning Commission, URA |
| Document Library on the same portal         | Diligent Community, flat PDF folders              | 2024-01-16 to 2025-07-15  | City Council, Planning Commission, URA |
| City website calendar (`happyvalleyor.gov`) | WordPress with The Events Calendar plugin         | Events from about 2025 on | Listings only, no documents            |

The "old site" from the earlier notes no longer hosts records. The city moved
its 2024 and early 2025 agendas, packets and minutes into the new portal's
Document Library, and its menu items "Meeting Agendas & Videos – Current" and "…
– Prior 2025" both point to the portal. Nothing earlier than January 2024 was
found online: the WordPress calendar shows no events on 2023 meeting dates, and
web searches turned up no older agendas or minutes. Older records would need a
public records request.

There is no overlap. The Document Library ends with the 2025-07-15 Council
meeting, and the portal's meeting records start with the 2025-08-19 Council
meeting. Both live on the same host, so one plugin can read both.

### New platform: Diligent Community

Host: `https://happyvalleyor.community.highbond.com`. The page footer reads "©
Diligent Community" and loads `iCompass_DIL_logo.svg`.

A one-vendor plugin (`plugins/source-diligent-community`) would cover other
iCompass and Diligent Community customers too.

**JSON API** (no auth, no API key; the portal's own pages call these):

- `GET /Services/MeetingsService.svc/meetings?from=YYYY-MM-DD&to=YYYY-MM-DD&loadall=true`
  lists every meeting in the range, past and scheduled. Fields: `Id`,
  `MeetingTypeId`, `MeetingTypeName`, `MeetingDate`, `MeetingDateTime`,
  `MeetingLocation`, `Name`, `Published`. On 2026-12-12 it returned 83 meetings,
  the earliest on 2025-08-19.
- `GET /Services/MeetingsService.svc/meetings/{id}/meetingDocuments` lists the
  meeting's documents with `Id`, `Type` (1 agenda, 2 minutes), `DocumentType`,
  `Format`, `LastModified`, and the agenda's full HTML.
- `GET /Services/MeetingsService.svc/meetings/{id}/meetingData` gives the
  location, members present and flags such as `Live` and `InPast`.
- `GET /api/videolink/{id}` returned an empty string for every meeting checked.

Meeting IDs aren't in date order (Id 190 is August 2025 and Id 285 is May 2026),
so key meetings by `Id` and sort by `MeetingDate`. The URA's meeting type name
has a trailing space (`"Urban Renewal Agency "`); match on `MeetingTypeId`.

Meeting type IDs in scope: City Council 22, Urban Renewal Agency 23, Planning
Commission 50. Others on the portal: Budget Committee 24, URA Budget Committee
26, Design Review Board 28, Hearings Officer 29, Public Art Committee 30,
Traffic and Public Safety Committee 51, Library Board 52, Parks Advisory
Committee 53.

**Human-facing URL patterns:**

- Listing by body: `/Portal/MeetingTypeList.aspx`
- Calendar: `/Portal/MeetingSchedule.aspx`
- Meeting page: `/Portal/MeetingInformation.aspx?Id={id}`
- Any document: `/document/{numeric id}/` or `/document/{guid}` (redirects once,
  then serves the file inline with a filename in `Content-Disposition`)

**Artifact types**, as `DocumentType` in `meetingDocuments`:

| `DocumentType` | `Type` | Format | What it is                                                                                             |
| -------------- | ------ | ------ | ------------------------------------------------------------------------------------------------------ |
| 1              | 1      | HTML   | Agenda, structured, with numbered items, presenters and per-item attachment links (`/document/{guid}`) |
| 4              | 1      | PDF    | Agenda packet: agenda plus all attachments. Marked `IsPublic: false` but downloads without auth.       |
| 53             | 2      | PDF    | Minutes. Added weeks later, after approval.                                                            |

Approved minutes also appear as an attachment on the next meeting's consent
agenda (for example "City Council - Apr 21 2026 - Minutes - Html").

**Recordings:** Minutes end with a "Meeting Recording" Zoom cloud link
(`https://happyvalleyor.zoom.us/rec/share/…`) and the warning "This is not a
permanent link, and videos may be removed after the retention period." The
August 2025 and January 2025 links already return "This recording does not
exist"; the November 2026 link still loads. Meetings are not posted to YouTube.
So the plugin should cache recordings as soon as minutes are published. Whether
Zoom recordings carry a transcript was not checked (it needs a browser session).

**Executive sessions** appear as their own agenda section, for example:

> 3\. Executive Session — Pursuant to ORS 192.660(2)(e) & ORS 192.660(2)(f) To
> negotiate real property transactions and to consider information or records
> that are exempt by law from public inspection.

The WordPress calendar entry for the same meeting repeats the statute ("an
executive session under ORS 192.660(2)(e) and ORS 192.660(2)(f)…"). Parse it
from the agenda HTML, which is the more reliable of the two.

### Document Library (2024 to mid-2025)

The portal's Document Library holds the pre-platform records as flat PDFs.

- Folder listing: `GET /api/documents?type=1` returns the root (folders `2024`,
  `2025`); `GET /api/documents?type=1&id={folder guid}` lists a folder's
  children (`guid`, `folder`, `title`, `extension`, `dateModified`).
- File download: `/document/{guid}`.
- Layout:
  `{year}/{body}/{MM-DD-YY} {Body} {Session} {Agenda Packet|Minutes}..pdf` (note
  the double dot). A few file names use other date formats, for example
  `7_15_2025 City Council - Regular Session Agenda Packet..pdf`.
- Counts on 2026-12-12: 170 files. City Council 61 (2024) and 39 (2025);
  Planning Commission 7 and 6; URA 2 and 1. Council has work and regular
  sessions as separate files.
- Artifact types: agenda packet and minutes only. No separate agenda, no HTML.
- Coverage is uneven: 2024 Planning Commission has only February, September and
  December; some meetings have a packet with no minutes.
- `2025/City Council/2025 Zoom Links..pdf` lists Zoom recording links for the
  2025-01-07 to 2025-07-15 Council meetings. The ones checked are already gone.

### City website calendar

`https://www.happyvalleyor.gov/event/{slug}/` (The Events Calendar plugin,
`?ical=1` gives an iCal file per event). Entries carry the Zoom link and, for
some meetings, the executive session statute, and link to the portal for
documents. Cloudflare returns 403 to requests from a cloud machine (including
the plugin's REST API at `/wp-json/tribe/events/v1/events`), so don't depend on
it; the portal has everything it has.

## North Clackamas School District (#4)

### Platform: BoardBook Premier

Vendor: Sparq Data Solutions ("© 2015-2026 Sparq Data Solutions Inc."). The
district's
[board page](https://www.nclack.k12.or.us/about-ncsd/school-board/school-board-meeting-dates-and-format)
links "Board Agenda and Minutes" to
`https://meetings.boardbook.org/Public/Organization/1564`. BoardBook is used by
many school districts, so this is a vendor plugin (`plugins/source-boardbook`).

No API or feed was found. Everything is server-rendered HTML with no auth.

**URL patterns** (organization `1564`):

- Listing: `/Public/Organization/1564`, one page with every meeting (297 on
  2026-12-12), newest first. Each row has date and time, title, meeting type
  (Regular, Special, Working, Committee, Hearing), location, Zoom and YouTube
  links, and links to the meeting's artifacts. The meeting ID in those links is
  the stable key.
- Agenda (HTML, with item numbers, times, presenters and attachments):
  `/Public/Agenda/1564?meeting={id}`
- Agenda packet (one PDF, agenda plus attachments):
  `/Public/DownloadAgenda/1564?meeting={id}`
- Minutes: `/Public/Minutes/1564?meeting={id}` redirects to
  `/Documents/CustomMinutesForMeeting/1564?meeting={id}`, a viewer page whose
  hidden input `NewDocumentViewerDocumentID` holds the file ID. If no minutes
  are posted yet, it redirects to the listing.
- Any file: `/Documents/DownloadPDF/{fileId}?org=1564` (PDF). Attachment links
  on the agenda are `/Documents/FileViewerOrPublic/1564?file={fileId}`.
- "Extras" (translated agendas in Spanish and Russian, other handouts):
  `/Meeting/Supplementals/1564?meeting={id}`
- Public notice: `/Public/PublicNotice/1564?meeting={id}` (two meetings only).

The site has a nightly maintenance window, midnight to 5 a.m. Central; schedule
imports outside it.

**Artifact types:** agenda (HTML), agenda packet (PDF), attachments (PDF and
DOCX), minutes (PDF, "draft" until approved on a later consent agenda, then
"final"), translated agendas, and the YouTube recording link.

**Executive sessions** are their own meetings titled "North Clackamas School
Board Executive Session", whose agenda opens "EXECUTIVE SESSION Convened under
Oregon Laws ORS 192.660 (2)(f)" followed by a notice to media.

**How far back:** the listing goes back to 2015-08-27. Agendas exist from the
start; minutes for almost every meeting since 2015; extras mostly from 2020.

| Year     | 2015 | 2016 | 2017 | 2018 | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026 |
| -------- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| Meetings | 9    | 26   | 30   | 22   | 26   | 29   | 29   | 27   | 22   | 25   | 26   | 26   |

### Recordings

Board meetings stream live to the district's YouTube channel
([UCzbqv6ZzSAwdI9zaydC1NuQ](https://www.youtube.com/channel/UCzbqv6ZzSAwdI9zaydC1NuQ)),
with titles like "Board Meeting November 19, 2026". BoardBook rows link only to
the channel, not to each video, so match videos to meetings by date in the
title. The channel's RSS feed
(`https://www.youtube.com/feeds/videos.xml?channel_id=UCzbqv6ZzSAwdI9zaydC1NuQ`)
lists the 15 newest uploads; older ones need the YouTube Data API.

DistrictView (below) has 138 of these board meeting videos from 2020-07-16 to
2026-06-04, so recordings go back to July 2020. Board meetings before then were
not found on YouTube.

Captions: DistrictView's transcripts are YouTube's automatic captions, so most
videos have them. Per-video caption tracks couldn't be checked directly: YouTube
rate-limits requests from cloud machines.

The district's Cablecast site (NCSD TV, `ncsdtv.nclack.k12.or.us`) has 1,063
shows but no board meetings; it's district programming only.

## Existing coverage (#5)

| Project              | Clackamas County | Happy Valley | NCSD                                | License                           | Activity                                  |
| -------------------- | ---------------- | ------------ | ----------------------------------- | --------------------------------- | ----------------------------------------- |
| Civic Band           | No               | No           | No                                  | None stated                       | Active                                    |
| LocalView            | No               | No           | No (see DistrictView)               | CC0 1.0                           | Active, dataset v27 released 2026-12-07   |
| DistrictView         | n/a              | n/a          | Yes: 138 videos, 2020-07 to 2026-06 | CC0 1.0                           | Active, dataset v16 released 2026-12-08   |
| Council Data Project | No               | No           | No                                  | MIT (code)                        | Mostly dormant                            |
| Agenda Watch         | Unknown          | Unknown      | Unknown                             | Terms forbid automated extraction | Live; its scraper is no longer maintained |

**Civic Band** ([civic.band](https://civic.band)): OCR'd minutes and agendas in
per-place Datasette sites with a JSON API. Its index of 1,245 sites has 21 in
Oregon (Gresham, Beaverton, Multnomah County, Oregon Metro and others) and none
of the three bodies. Run by the Raft Foundation; new places are still being
added. Not a source.

**LocalView** ([localview.net](https://www.localview.net),
[dataset](https://doi.org/10.7910/DVN/NJTBEM)): metadata and YouTube automatic
captions for 308,637 local government meeting videos, 2007 to 2026-06. Of 9,198
Oregon videos, none are from Clackamas County or Happy Valley (neither posts
meetings to YouTube that LocalView tracks); the only nearby hit is a Gladstone
Council meeting held jointly with Clackamas Fire. Not a source.

**DistrictView** ([districtview.net](https://districtview.net),
[dataset](https://doi.org/10.7910/DVN/ERDATA)): LocalView's companion for school
boards. It has the NCSD channel (LEA ID 4108830): 138 videos from 2020-07-16 to
2026-06-04, with title, description, date, duration and an auto-caption
transcript for each. CC0, so it can be used freely. Use it as a cross-check for
NCSD video matching and as a backfill of captions for 2020 to mid-2026; the
dataset lags YouTube by about six months, so it can't replace the plugin.

**Council Data Project**
([github.com/CouncilDataProject](https://github.com/CouncilDataProject)): about
20 city and county instances (Seattle, King County, Portland, Denver and
others). Portland is the only Oregon one; none for these bodies. Code is MIT.
Instances were last touched in September 2025 and the org warns that some no
longer collect data; [prior-art-data-models.md](prior-art-data-models.md) found
no substantive backend change since December 2023. Not a source.

**Agenda Watch** ([agendawatch.org](https://agendawatch.org)): Big Local News'
searchable agendas and minutes. Its coverage list and search need a MuckRock
account in a verified newsroom, so coverage couldn't be checked. It's unlikely
to hold these bodies: it's built on civic-scraper, which supports CivicPlus,
Legistar, Granicus, CivicClerk and PrimeGov, none of which these bodies use, and
civic-scraper is no longer publicly maintained. Its terms forbid "data mining"
and "any automated extraction", so it can't be a source even if it did.

## Open questions

- Do NCSD's YouTube board meeting videos each have a caption track?
  DistrictView's transcripts suggest most do, but per-video tracks weren't
  checked because YouTube rate-limits requests from cloud machines. Check with
  the YouTube Data API (`captions.list`) when building the NCSD plugin.
- ~~Do Happy Valley's Zoom cloud recordings include Zoom's audio transcript or
  captions?~~ Yes: all 15 Council recordings checked load a WebVTT transcript
  with speaker labels
  ([recordings-and-costs.md](recordings-and-costs.md#city-of-happy-valley)).
- How long does Happy Valley keep Zoom recordings? A December 2025 link still
  worked on 2026-12-12 and August 2025 links were gone, so somewhere between 12
  and 16 months. Archiving them promptly is tracked in its own issue.

Sources: the sites and datasets linked above, read 2026-12-12. LocalView and
DistrictView counts come from `meta_localview.parquet` and
`meta_districtview.parquet` in their Dataverse releases.
