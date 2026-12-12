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

All three were checked against the live sites in December 2026.

### Clackamas County

Verified 2026-12-12 against the live site (issue #2). Example pages are linked
so a later check can compare.

#### Platform

- `www.clackamas.us` is Drupal 11 on Acquia (Varnish in front:
  `cache-control: max-age=21600`, `x-cache: HIT`). It's a custom county build,
  not a vendor meeting platform, so it needs its own plugin (e.g.
  `plugins/source-clackamas-county`).
- Meetings are one content type (`ccts-meeting`), so every body's meeting pages
  share the same markup: `<h1 class="page-header">` holds the title, and
  `.field--name-field-ccts-start-date time[datetime]` holds the start time in
  UTC.

#### Meeting URLs and listings

- Meeting pages are `/meetings/{group}/{type}/{YYYY-MM-DD}`, e.g.
  [/meetings/bcc/business/2026-12-03](https://www.clackamas.us/meetings/bcc/business/2026-12-03).
- **The date is not unique.** A second node on the same day gets a Drupal
  suffix: `-0`, `-1`, `-2`, e.g.
  [/meetings/bcc/presentation/2026-12-15-1](https://www.clackamas.us/meetings/bcc/presentation/2026-12-15-1).
  Policy sessions are one node per topic, so one Tuesday can have four or five.
  Use the full path as the dedup key, not the date.
- Notices that no meeting will happen are meeting nodes too, e.g.
  [/meetings/bcc/business/2026-11-23](https://www.clackamas.us/meetings/bcc/business/2026-11-23).
  Titles also carry status like "*Revised", "Cancelled" or "Moved to Virtual
  Meeting".
- Listings paginate with `?page=N`, zero-based, about 20 per page, newest first,
  and future meetings included. The pager only links nearby pages plus the last
  one, so read the last page number from the pager.
- Listing pages also carry a sidebar of upcoming meetings from other types. Keep
  only links that match the listing's own path prefix.
- Shortened links like `/node/ap1` or `/node/ab14` inside meeting bodies are
  redirects (301) to documents. Follow redirects.

| Body                          | Listing                                                                          | Earliest in listing | Pages (Dec 2026) |
| ----------------------------- | -------------------------------------------------------------------------------- | ------------------- | ---------------- |
| BCC business meetings         | [/meetings/bcc/business](https://www.clackamas.us/meetings/bcc/business)         | 2012-01-05          | 36               |
| BCC policy sessions           | [/meetings/bcc/presentation](https://www.clackamas.us/meetings/bcc/presentation) | 2017-01-10          | 75               |
| BCC issues & updates          | [/meetings/bcc/issues](https://www.clackamas.us/meetings/bcc/issues)             | 2021-03-23          | 15               |
| BCC land use hearings         | [/meetings/bcc/landuse](https://www.clackamas.us/meetings/bcc/landuse)           | 2018-08-01          | 2                |
| Other BCC meetings            | [/meetings/bcc/other](https://www.clackamas.us/meetings/bcc/other)               | 2020-03-16          | 4                |
| C4                            | [/meetings/c4/c4meetings](https://www.clackamas.us/meetings/c4/c4meetings)       | 2024-03-07          | 2                |
| C4 Metro Subcommittee         | [/meetings/c4/metro](https://www.clackamas.us/meetings/c4/metro)                 | 2024-04-17          | 2                |
| Housing Authority (HACC)      | none: items sit inside BCC business meetings and issues sessions                 | —                   | —                |
| Water Environment Services    | none: items sit inside BCC business meetings                                     | —                   | —                |
| North Clackamas Parks (NCPRD) | separate site, see below; consent items also inside BCC business meetings        | —                   | —                |

- The policy session listing also holds executive sessions, e.g. "Executive
  Sessions: BCC, WES and NCPRD".
- Joint bodies appear as agenda sections inside a BCC business meeting, e.g.
  "HOUSING AUTHORITY CONSENT AGENDA", "WATER ENVIRONMENT SERVICES CONSENT
  AGENDA", "NORTH CLACKAMAS PARKS & RECREATION DISTRICT CONSENT AGENDA",
  "SERVICE DISTRICT #5 (STREET LIGHTING) …", "LIBRARY SERVICE DISTRICT …". Those
  headings are how to tag a meeting with its convened bodies. The
  [Housing Authority board page](https://www.clackamas.us/housingauthority/housing-authority-of-clackamas-county-board)
  says its meetings are BCC meetings. The `/wes` section has no meetings page.
- Before 2024, C4 meetings aren't on the county site. Their videos are on
  YouTube and the Internet Archive from 2020 (see Video).
- [/bcc/business2010](https://www.clackamas.us/bcc/business2010) through
  `/bcc/business2016` are year index pages (packet and video links per meeting).
  They're the only index for 2010–2011, which have no meeting nodes.

#### Page layouts

There are two layouts on the same content type, so detect by markup, not by
date:

- **Field layout (2012 to 2025-10-09)**: artifacts are separate Drupal link
  fields, `.field--name-field-ccts-{agenda,minutes,packet,video,audio}`, each a
  link labelled with its type. From about late 2013 the agenda is also the body
  text, with item links to documents. Example:
  [2025-10-02](https://www.clackamas.us/meetings/bcc/business/2025-10-02),
  [2018-06-07](https://www.clackamas.us/meetings/bcc/business/2018-06-07).
- **Inline layout (2025-10-16 onward)**: the body starts with a "Meeting
  materials" panel linking to `#agenda`, `#minutes` and a YouTube URL. The
  agenda and minutes are HTML in the page under `<h2 id="agenda">` and
  `<h2 id="minutes">` ("Draft minutes" until approved), not PDFs. Example:
  [2026-12-03](https://www.clackamas.us/meetings/bcc/business/2026-12-03). C4
  and policy session pages use the same panel; their packets link to documents.
- So the "redesign" is a change in how meetings are authored, on 2025-10-16 for
  business meetings. It isn't a different site. One parser can handle both
  layouts with two branches. The 2010–2016 year index pages are a third, simple
  format.
- Inline minutes change over time (draft → approved), so hash the page section
  as well as linked files.

#### Artifacts by year (BCC business meetings)

Sampled about six meetings a year.

| Years         | Agenda                        | Minutes     | Packet   | Video                           |
| ------------- | ----------------------------- | ----------- | -------- | ------------------------------- |
| 2010–2011     | —                             | —           | PDF      | YouTube (year index pages only) |
| 2012          | —                             | —           | PDF      | —                               |
| 2013          | body text from about Dec 2013 | PDF         | PDF      | —                               |
| 2014–2021     | body text, sometimes also PDF | PDF         | PDF      | YouTube from mid-2014           |
| 2022–2025-10  | body text plus PDF            | PDF         | per item | YouTube                         |
| 2025-10-16 on | inline HTML                   | inline HTML | per item | YouTube                         |

- From 2022 the packet field stops. Each agenda item links its own document
  instead.
- Policy sessions: packet plus **audio** MP3 from 2017 to early 2020 (served
  from `mediastream.clackamas.us/vod/mp3/…`, which redirects to
  `docs.clackamas.us/archive/mp3/…`), then video from 2020.
- Some meetings have no artifacts at all, e.g. cancellations.

#### Documents (`docs.clackamas.us`)

- Links are `https://docs.clackamas.us/documents/drupal/{uuid}`. Pages before
  2025 link the same UUIDs on `dochub.clackamas.us`, which serves the same file,
  so normalize the host before dedup.
- Responses carry `Content-Disposition: inline; filename="…"` (e.g.
  `"2025.10.02 BCC Minutes.pdf"`, `"bcc20120105.pdf"`) and a real `Content-Type`
  (`application/pdf` seen everywhere). Use the filename as a label, not an
  identity.
- No size: responses are chunked with no `Content-Length`, no `ETag`,
  `Last-Modified` is always 1970-01-01, and `Cache-Control: no-store`. Range
  requests are ignored. To detect a change, download the file and hash it.
- A bad UUID returns 404. HEAD works.

#### Video

- Meetings stream on the county YouTube channel, now titled "#ClackCo TV"
  (`@ClackCoTV`, channel ID `UCDZICB24FA1oRTOuXM7cEug`; the old URL
  `youtube.com/user/ClackamasCounty` still works). The channel has a public Atom
  feed: `https://www.youtube.com/feeds/videos.xml?user=ClackamasCounty` (latest
  15 uploads).
- A video can cover several sessions. Policy session pages link one video with a
  time offset (`watch?v=…&t=7309s`).
- The 2021-06-10 business meeting video was removed by YouTube and re-hosted by
  the county at `dochub.clackamas.us/media/video/{uuid}`. That link now
  redirects to a 404, so the re-hosted copy is gone too
  ([page](https://www.clackamas.us/meetings/bcc/business/2021-06-10)). Cache
  early.
- **Internet Archive mirrors the whole channel**: collection
  [`cg_0838`](https://archive.org/details/cg_0838) (about 4,400 items, 2013 to
  this week, uploaded by a volunteer, described as updated roughly weekly). Each
  item's metadata has `youtube-id` and `youtube-webpage-url`, so match on
  YouTube ID. About 600 items have "Board of County Commissioners" in the title,
  about 210 "Policy Session" (2020+) and about 120 C4 (2020+). Query with
  `advancedsearch.php?q=collection:cg_0838 AND …&output=json`.
- **Captions**: Internet Archive items carry English and Spanish `.vtt` files
  copied from YouTube (2015 onward in samples, missing from some 2023–2024
  items). Many also have Archive-generated ASR `.srt`. YouTube's own caption
  list couldn't be checked from here: watch pages redirect for automated
  clients. Use the Archive copies.

#### Feeds and APIs

- No meeting API, iCal or meeting RSS. `/jsonapi` is a 404, and `?_format=json`
  on a meeting returns 406.
- [`/rss.xml`](https://www.clackamas.us/rss.xml) is a site-wide feed of the 10
  most recent nodes, often meetings. It works as a cheap "something changed"
  signal, but too few items to rely on.
- YouTube's channel Atom feed and the Internet Archive search API are the
  structured options for video.
- So: scrape HTML listings and pages, and use the feeds above as hints.

#### Robots and rate limits

- [`robots.txt`](https://www.clackamas.us/robots.txt) is the Drupal default. It
  disallows `/admin/`, `/search/`, `/node/add/`, `/user/…`, and blocks
  SemrushBot and AhrefsBot. `/meetings/` is allowed, and there's no
  `Crawl-delay`.
- `docs.clackamas.us/robots.txt` is a 404.
- About 300 requests at 1–2 per second drew no 429s, no challenges and no
  `Retry-After`. Listings are cached for up to 6 hours at the edge, so a new
  meeting can take that long to appear.
- Still send the identifying User-Agent and stay around 1 request per second. A
  full business-meeting backfill is about 36 listing pages plus 700 meeting
  pages.

#### North Clackamas Parks & Recreation District (NCPRD)

- The county BCC page now sends NCPRD to its own site,
  [ncprd.org/public-meetings](https://ncprd.org/public-meetings): Nuxt on a
  Strapi CMS.
- **It has a public JSON API**: `https://cms.ncprd.org/api/meetings` (Strapi v4,
  `pagination[pageSize]`, `sort=startTime:asc`). Each record has `title`,
  `startTime`/`endTime` (UTC), `location`, `meetingType`, and `agenda`,
  `packet`, `video` and `minutes` URLs (PDFs on `cms-assets.ncprd.org`). It held
  58 records from 2025-10-07 on, including BCC sessions, the District Advisory
  Committee and the Milwaukie Community Center Advisory Board.
- The site says past materials stay online for only six months, so capture
  early. This fits a small separate plugin (an API source, not scraping).

#### Not re-checked

- Policy sessions have no public comment (carried over from earlier notes).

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
  permanent link". Links from mid-2025 are already dead; December 2025 still
  plays. Each recording carries Zoom's own audio transcript (WebVTT, with
  speaker labels), so the Council needs no speech-to-text. Capture the
  transcript, and cache recordings, as soon as minutes appear. No YouTube.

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
3. Clackamas County archive backfill (field-layout pages, 2010–2016 year index
   pages, Internet Archive video)

## Open questions

- Where are C4 agendas and minutes from before March 2024?
- Does YouTube have captions on recent meetings that the Internet Archive copies
  lack? It matters most for Board business meetings, which have had no captions
  in the Archive since January 2023 (about 4 hours a month; see
  [docs/research/recordings-and-costs.md](docs/research/recordings-and-costs.md#clackamas-county)).
- ~~What does Oregon's Public Meetings Law require for notice, minutes, and
  recordings, and which local bodies are subject to it?~~ All initial bodies are
  subject; see
  [docs/research/oregon-public-meetings-law.md](docs/research/oregon-public-meetings-law.md#the-initial-bodies).
- Which other cities and special districts in the county to add next, and which
  platforms they use?
