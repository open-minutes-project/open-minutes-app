# Plan

## Problem

Understanding what happens in public meetings at various levels of government is
difficult:

- It's hard to know how decisions happen over time
- Published meeting minutes may not give enough information
- Recordings, when available, may be lengthy and hard to search

## Audience

- First: me, following a handful of local public bodies (see
  [LOCAL_BODIES.md](LOCAL_BODIES.md))
- Eventually: the public, read-only. Build so that opening it up later doesn't
  require a redesign (stable URLs and IDs, a documented API, an accessible UI).
  Public editing may come later; see Data Model for what to design for now.

## Goals

Outcomes, not features:

- Public bodies are organized, searchable, and easy to traverse
- All published information for each meeting is findable in one place
  - At minimum, links to the published source
  - Ideally, cached copies of documents, since government sites reorganize and
    links rot
- Coverage is measurable: for each tracked body, every meeting, with agenda,
  packet, minutes, and recording where they exist. Gaps are shown, not hidden.
- I find out about upcoming meetings without checking each body's website
- Keeping data current needs little manual effort
- New data sources can be contributed without changing the app
- The data model fits a wide variety of public bodies and meeting structures

## Non-goals (for now)

- Decision tracking (designed for, not built; see Data Model)
- Public editing, contributor accounts, and moderation
- Translation (interface and content)
- Commercial API access
- Hosting or archiving video
- Public records requests: the tool only uses information already published
- Coverage beyond the initial bodies until they're complete

## First version

A small set of local bodies across a county, a city, and a school district. The
specific bodies and what's known about their sources are in
[LOCAL_BODIES.md](LOCAL_BODIES.md).

Scope:

- Bodies and meetings, with links to agendas, packets, minutes, and recordings
- Imported automatically on a schedule by source plugins
- Full-text search over meetings, agenda items, and document titles
- iCal and RSS feed per body (subscriptions with no accounts)
- Admin page listing sources, their last import, and recent failures
- Coverage view per body: which meetings are missing which artifacts

## Features

- Source plugins, configured per body at runtime (see Source Plugins)
- Manual and scheduled import jobs
- Search and filter meetings, public bodies, documents, and transcripts
- Subscriptions: iCal and RSS feeds, then email notifications per body (double
  opt-in, one-click unsubscribe, no account required)
- Transcripts: existing captions first; speech-to-text only when affordable
- Press coverage: link news articles to the meetings, agenda items, bodies, and
  people they cover. Added by hand from the admin page at first (see Data Model)
- \[Future\] Suggested press links: a press feed (e.g. a local outlet's RSS)
  proposes articles that likely match a meeting by body, date, and topic, for
  approval in the admin page
- \[Future\] Public API (versioned from `/v1/`) and bulk downloads
- \[Future\] Track decisions (question, deliberation, answer) over time

## Data Model

Start from existing civic data standards rather than inventing one:
[Open Civic Data](https://open-civic-data.readthedocs.io/) (OCD) and
[Popolo](https://www.popoloproject.com/). OCD is dated, so treat it as a
vocabulary to borrow from and extend for artifacts, transcripts, and provenance.

```
Division (geography) → Jurisdiction → Body ⇄ Meeting → AgendaItem
                                        ↘ Membership ← Person
Meeting / AgendaItem → Artifact (typed, versioned)
PressItem ⇄ PressLink ⇄ Meeting / AgendaItem / Body / Person
Source (plugin + config) → ImportRun (status, counts, errors, plugin version)
                         → RawPayload (untouched, re-parseable)
```

- **Identifiers**: use OCD division IDs or Census GEOIDs so other places and
  countries fit later.
- **Bodies** belong to a jurisdiction without having to sit inside one (e.g. a
  coordinating committee of county and city officials). Bodies have a lifecycle:
  created, renamed, merged, dissolved.
- **Meetings ⇄ bodies is many-to-many**: one session can convene several bodies
  at once (e.g. a county board also sitting as its housing authority).
- **Meeting status**: scheduled, held, cancelled, rescheduled. Executive
  sessions are tagged as closed.
- **Artifacts** are a typed table: agenda, packet, draft minutes, minutes,
  attachment, video, audio, transcript. Each has a source URL, retrieved-at
  time, content hash, and version history; draft minutes become approved minutes
  as a new version, not an overwrite. Some bodies call minutes "notes."
- **Press coverage** is kept separate from official artifacts, since it isn't a
  government record. A press item stores the URL, headline, outlet, author,
  published date, and an archived-copy link (e.g. Internet Archive), but not the
  article text. A link table connects one press item to any number of meetings,
  agenda items, bodies, or people, with who added the link and when. Re-check
  press URLs with the same link-health job as artifacts.
- **Raw payloads** are stored untouched; normalized records are derived from
  them, so an improved parser can re-run without re-fetching.
- **Provenance per field**: who set it (plugin, user, moderator) and when. If
  human edits are ever allowed, a human edit wins over the plugin and is
  flagged, so the next import doesn't overwrite it.
- **Time zones**: store each meeting's local time zone, not just UTC.
- **Stable agenda item IDs**: items that recur across meetings (Legistar's
  "matters") keep one ID, so decision tracking can be added without a migration.
- **Flexible extras**: a JSON column for jurisdiction- or platform-specific
  fields. Promote a field to a real column once several sources use it.
- **Which bodies count**: lean toward inclusion, but only bodies actually
  subject to open meeting laws in their jurisdiction. Groups listed on
  government sites that aren't subject to them, such as some neighborhood
  associations, are left out. Record the legal basis for each tracked body, and
  which artifacts the law requires, expects or leaves voluntary (proposal in
  [docs/research/oregon-public-meetings-law.md](docs/research/oregon-public-meetings-law.md#proposal-recording-legal-basis-and-required-artifacts)).

## Source Plugins

Each data source is a Node.js package with a plugin interface, so outside
contributors can add sources without changing the app.

- **Packages**: `packages/source-sdk` defines the interface; each plugin is its
  own package (e.g. `plugins/source-boarddocs`, or
  `plugins/source-<jurisdiction>` for a custom site).
- **Interface** (sketch): `id`, `version`, `configSchema` (validates per-body
  settings), `listMeetings(range)`, `getMeeting(ref)`. Plugins return normalized
  records plus the raw payloads they were derived from.
- **Plugins don't touch storage or the network directly.** The host passes in a
  `fetch` that rate-limits per host, respects robots.txt, and sends an
  identifying User-Agent, plus a logger and cache. The host validates and stores
  whatever the plugin returns. This keeps plugins small and testable, and a
  broken plugin can't corrupt data.
- **Registered at build time**: Workers can't install packages at runtime, so
  plugins are bundled into the ingest Worker. Which plugin a body uses, and its
  settings, is runtime data.
- **Runtime constraints**: plugins must run on Workers: web-standard APIs and
  `nodejs_compat` only, no file system, no native dependencies.
- **Test kit**: the SDK ships a conformance suite. Plugin authors run it against
  saved fixtures of real pages; it checks schema validity and that output is
  deterministic. A site redesign shows up as a failing test.
- **Plugin per platform where possible**: many bodies share a few vendors
  (Legistar, Granicus, CivicPlus AgendaCenter, BoardDocs, iCompass, PrimeGov),
  so one plugin covers many bodies. Custom-built government sites get their own
  plugin.
- **Published sources only**: plugins use information the body already
  publishes. No data from public records requests.
- **Prefer, in order**: official API → RSS/iCal feed → HTML scraping → headless
  browser (last resort).
- **Multiple sources per body**: a body can have more than one source over time
  (e.g. a city moving from an old platform to a new one).
- **Link health**: re-check artifact links periodically and cache copies early.
  Hosted videos get taken down and re-hosted elsewhere. Consider the Internet
  Archive for preservation.

### Transcripts

The riskiest piece. Workers can't run yt-dlp, YouTube often blocks datacenter
IPs, and downloading may break YouTube's terms. In order:

1. Existing captions (YouTube auto-captions, platform-provided captions)
2. The body's own media host, which often exposes media files
3. Workers AI Whisper on audio the app is allowed to fetch, chunked for long
   meetings, within the monthly budget

The #35 spike
([captions-from-a-worker.md](docs/research/captions-from-a-worker.md)) settled
the routes: YouTube's API can't fetch another channel's captions and its other
endpoints break its terms, so captions come from the Internet Archive mirror
(Clackamas), DistrictView (NCSD backfill) and Zoom (Happy Valley), and Whisper
runs on Archive or body-hosted audio, never YouTube's.

Label transcripts as machine-generated and keep them distinct from official
records. Store timestamps. Allow corrections later. Never store video; store
audio only if needed for re-transcription.

## Implementation

- Repo: Mise + PNPM monorepo (`apps/web`, `workers/ingest`, `packages/db`,
  `packages/source-sdk`, `plugins/source-*`)
- Full-stack app: Nuxt
- Deployment: Cloudflare Workers with static assets, not Pages
  - Cloudflare recommends Workers for new full-stack apps; new features land
    there first, while Pages keeps working
  - Workers can consume Queues and run Cron Triggers; Pages Functions can't, so
    the ingest side would need a separate Worker anyway
  - Use Nitro's `cloudflare_module` preset and `wrangler deploy` (not
    `wrangler pages deploy`); assets are served from `.output/public`
  - Static asset requests are free on both, so cost doesn't decide it
  - Note: Workers serve static assets before running the Worker by default
    (`run_worker_first` changes this), and the `ASSETS` binding must be declared
    in wrangler config rather than injected
  - Refs:
    [Nuxt on Workers](https://developers.cloudflare.com/workers/frameworks/framework-guides/nuxt/),
    [Workers vs. Pages](https://developers.cloudflare.com/workers/static-assets/compatibility-matrix/)
- Authentication: Better Auth (Kysely adapter); only needed for admin at first
- Persistence: Cloudflare D1, with SQLite FTS5 for search. Watch D1's
  per-database size limit as artifact versions and edit history grow.
- ORM / query builder: Kysely with a D1 dialect; decide how Better Auth's schema
  and app migrations coexist
- Storage: Cloudflare R2 (raw payloads, document copies, optional audio)
- Scheduling: Cron Triggers
- Background work: Cloudflare Queues; Workflows for multi-step jobs (fetch →
  transcribe → index)
- Headless browser: Cloudflare (details TBD)
- Later: Vectorize for semantic search over transcripts
- Email: Cloudflare Email Service (`send_email` binding) behind a small sender
  interface, with Amazon SES or Resend as fallbacks; see
  [docs/research/email-provider.md](docs/research/email-provider.md)
- Design: Adhere to Gov UK and/or USDS design recommendations; meet WCAG

## Operations

Budget for the 1 hour/week upkeep:

- Each source records its last successful import
- Alert when a source fails N consecutive runs or returns zero items (the most
  common failure is a scraper that silently returns nothing)
- Show "last verified" per body in the UI
- Admin page shows failing sources first, so the weekly hour starts there

## Licensing

- The database is licensed CC-BY: reuse requires attribution.
- The underlying government documents can't be relicensed; the app links to and
  indexes them, and caches copies for preservation.
- Check the terms of third-party video hosts before copying media.
- Press coverage is linked, never copied: store metadata and a link, not article
  text. Press items aren't covered by the database's CC-BY license beyond their
  metadata.
- No commercial API access for now. Note that CC-BY itself allows commercial
  reuse of the data, so this limits API access, not the license.

## Prior Art

Read before finalizing the data model; check each project's current activity
before relying on it. Plugins are TypeScript, so Python projects are references
rather than dependencies.

- [Open Civic Data](https://open-civic-data.readthedocs.io/): shared schema for
  divisions, jurisdictions, people, organizations, events
- City Scrapers (City Bureau): community scrapers for public meetings; useful
  architecture and benchmark (Chicago: 100+ bodies)
- civic-scraper (Big Local News): scrapers for CivicPlus, Legistar, Granicus,
  CivicClerk, PrimeGov; powers Agenda Watch
- Councilmatic (DataMade): OCD-based, legislation-focused
- Council Data Project: Legistar + recordings + open-source transcription;
  closest to the transcript goal
- Civic Band (Philip James): solo project indexing PDF minutes; a realistic
  model for running costs
- Documenters (City Bureau): human-documented meetings and editorial review
- LocalView: large dataset of meeting videos found via YouTube
- MeetingBank: transcripts with word-level timing; CC BY-NC-SA, so a reference
  only, not a data source

Potential collaborators to contact early: City Bureau, Big Local News, Philip
James.

## Cost Estimate

Current pricing, read 2026-12-12. Usage, sizes and sources are in
[docs/research/recordings-and-costs.md](docs/research/recordings-and-costs.md).

| Item                                                                                                                                                                                                                     | Est. / month    | Basis                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | --------------------------------------------------------- |
| [Workers Paid plan](https://developers.cloudflare.com/workers/platform/pricing/)                                                                                                                                         | $5              | Subscription; imports stay inside included usage          |
| [D1](https://developers.cloudflare.com/d1/platform/pricing/)                                                                                                                                                             | $0              | About 0.45 GB after the backfill; 5 GB included           |
| [R2](https://developers.cloudflare.com/r2/pricing/)                                                                                                                                                                      | $0.55–$0.90     | About 40 GB of cached documents, +4 GB a year; 10 GB free |
| [Workers AI transcription](https://developers.cloudflare.com/workers-ai/platform/pricing/)                                                                                                                               | $0              | 5–20 hours a month; inside the free daily Neurons         |
| [Queues](https://developers.cloudflare.com/queues/platform/pricing/), [Workflows](https://developers.cloudflare.com/workflows/reference/pricing/), [Browser Run](https://developers.cloudflare.com/browser-run/pricing/) | $0              | Inside included usage                                     |
| [Email sending](https://developers.cloudflare.com/email-service/platform/pricing/)                                                                                                                                       | $0–$8           | $0 for the owner; about $7 at 1,000 subscribers           |
| **Total**                                                                                                                                                                                                                | **about $5.60** | **Cap $25; up to about $14 with 1,000 subscribers**       |

D1's per-database limit is 10 GB and can't be raised; transcripts with their FTS
index are the largest part. Watch it if coverage grows well beyond the initial
bodies.

When approaching the cap, pause transcription first, then reduce import
frequency. At current prices neither is close to needed.

## Constraints

- Limited funds ($25 per month max)
- Limited upkeep time (1 hour per week)

These are reference targets for a personal project. They would change if the
tool became part of a nonprofit.

## Milestones

1. Data model, D1 schema, migrations; source SDK with test kit
2. First plugin, scheduled import, import-run tracking
3. Browse and search UI; iCal/RSS feeds; coverage view
4. Plugins for the remaining initial bodies
5. Failure alerts and admin page
6. Email notifications; press coverage links (added by hand)
7. Archive backfill for the initial bodies
8. Captions/transcripts for meetings that have them
9. \[Future\] Public API and bulk downloads; suggested press links; decision
   tracking; public editing

## Decisions

- **Public use**: read-only first. Editing, accounts, and moderation later, if
  at all.
- **Constraints**: $25/month and 1 hour/week are reference targets; they would
  change under a nonprofit.
- **Which bodies**: inclusive, limited to bodies subject to open meeting laws.
- **Data license**: CC-BY.
- **Commercial API use**: not for now.
- **Database**: D1 (Postgres considered and declined for cost and stack fit).
- **DuckDB**: left out for now.
- **Notifications**: email, alongside iCal/RSS feeds.
- **Translation**: left out for now.
- **Public records requests**: none; only already-published information.

## Open Questions

- ~~How should each body's open meeting law requirements (notice, minutes,
  recordings) be recorded?~~ Answered in
  [docs/research/oregon-public-meetings-law.md](docs/research/oregon-public-meetings-law.md):
  Oregon requires notice and either minutes or a recording within a reasonable
  time, but not online posting, except that school boards must post video within
  seven days (ORS 192.655). All initial bodies are subject. Proposed: a
  `legal_authority` table of citations, a `body_legal_basis` per body, and
  `artifact_rule`s marked required, expected or voluntary, so coverage can tell
  a legal gap from a missing courtesy copy. Needs an ADR before the schema.
- ~~Which email service, and does it fit the budget?~~ Answered in
  [docs/research/email-provider.md](docs/research/email-provider.md): Cloudflare
  Email Service. About 80 emails a month for the owner alone and 2,500 at 100
  subscribers, both $0 on Workers Paid; about $7 a month at 1,000 subscribers.
  It's in beta and its terms say transactional only, so recheck before opening
  sign-ups to the public. Needs a domain with DNS on Cloudflare.
- ~~How many hours of recordings per month, and what does transcription cost at
  that volume?~~ Answered in
  [docs/research/recordings-and-costs.md](docs/research/recordings-and-costs.md):
  about 20 hours a month, 15 of them already transcribed (YouTube captions, Zoom
  transcripts). Whisper on the rest costs about $0.16 a month at list price and
  falls inside the free allocation. The archive backfill is about 1,800 hours,
  280 without any transcript: about $9, or $0 paced over 80 days.
