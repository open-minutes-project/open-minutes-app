# Plan

What the Open Minutes Project is for, what it deliberately leaves out, and the
principles behind its design. Decisions that refine these are recorded as ADRs
in [docs/adr](docs/adr); research behind them is in
[docs/research](docs/research).

## Problem

Understanding what happens in public meetings at various levels of government is
difficult:

- It's hard to know how decisions happen over time
- Published meeting minutes may not give enough information
- Recordings, when available, may be lengthy and hard to search

## Audience

- Anyone can read records, search and browse places at
  <https://openminutesproject.org>. Readers can request coverage and report
  problems. Contributors can suggest changes for review (ADR 0012).
- Coverage started with a few bodies in Clackamas County, Oregon (see
  [docs/research/initial-bodies.md](docs/research/initial-bodies.md)). The
  platform is built to serve public bodies anywhere in the US, set up by
  configuration rather than code (see
  [docs/research/us-wide-standardization.md](docs/research/us-wide-standardization.md)
  and [ADR 0011](docs/adr/0011-sandboxed-plugins-and-host-routing.md)).

## Goals

Outcomes, not features:

- Public bodies are organized, searchable, and easy to traverse
- All published information for each meeting is findable in one place
  - At minimum, links to the published source
  - And the Internet Archive's copy, since government sites reorganize and links
    rot. The app keeps no copies of its own (ADR 0013).
- Each meeting's transcript is its primary content; agendas, minutes and other
  records are secondary. Meetings without one are transcribed from the audio.
- Coverage is measurable: for each tracked body, every meeting, with agenda,
  packet, minutes, and recording where they exist. Gaps are shown, not hidden.
- I find out about upcoming meetings without checking each body's website
- Keeping data current needs little manual effort
- New data sources can be contributed without changing the app
- A new government can be added without code: its platform is detected and its
  bodies listed by a plugin, and body choices are settings
- Nothing in core assumes one state's laws, time zone or citation style
- The data model fits a wide variety of public bodies and meeting structures

## What maturity requires

- Discover governments in all 50 states and DC. Show actual coverage and accept
  requests for named bodies. Build or enable an individual source only on
  request or explicit opt-in. Keep platform detection, mapping suggestions and
  scheduling separate (ADR 0018).
- Make finding, reading and following meetings work at phone widths, by keyboard
  and with assistive technology. Expose missing records, import failures and
  provenance. Preserve original links and human corrections.
- Trace a decision from its matter to agenda items, motions and published
  outcomes across meetings. Keep the evidence for each outcome visible.
- Identify public officials in transcripts where evidence supports attribution.
  Preserve anonymous labels for uncertain speakers and private commenters.
- Publish documented, versioned read APIs with stable identifiers and bounded
  results. Exercise upgrades, recovery and cost limits in repeatable checks.

## Non-goals (for now)

- Public edits without review and automatic tracking of discovered sources
- Translation (interface and content)
- Commercial API access
- Hosting or archiving video
- Public records requests: the tool only uses information already published

## Features

- Source plugins, configured per body at runtime (see Source Plugins)
- Scheduled imports, and one-off imports from the admin pages
- Search and filter meetings, public bodies, documents, and transcripts
- Coverage view per body: which meetings are missing which records
- Subscriptions: iCal and RSS feeds, and email notifications per body (double
  opt-in, one-click unsubscribe, no account required)
- Transcripts: existing captions first; speech-to-text within a budget
- Press coverage: link news articles to the meetings, agenda items, bodies, and
  people they cover, added by hand from the admin pages (see Data Model)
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
  which artifacts the law requires, expects or leaves voluntary
  ([ADR 0008](docs/adr/0008-legal-basis.md),
  [ADR 0009](docs/adr/0009-artifact-rules-and-coverage.md)).

## Source Plugins

Each data source is a plugin, so outside contributors can add sources without
changing the app. How to write one is in `source-sdk/README.md` in the public
[plugins repository](https://github.com/open-minutes-project/plugins).

- **Packages**: the plugins repository, checked out at `plugins/` at a pinned
  commit, holds `source-sdk` (the interface) and one package per plugin (e.g.
  `source-boarddocs`, or `source-<jurisdiction>` for a custom site).
- **Interface**: `id`, `version`, `configSchema` (validates per-source
  settings), `listMeetings(range)`, `getMeeting(ref)`, and `detect` and
  `listBodies` so a government can be set up from the admin pages. Plugins
  return normalized records plus the raw payloads they were derived from.
- **Plugins don't touch storage or the network directly.** The host passes in a
  `fetch` that rate-limits per host, reads robots.txt, and sends an identifying
  User-Agent, plus a logger and cache. The host validates and stores whatever
  the plugin returns. This keeps plugins small and testable, and a broken plugin
  can't corrupt data. Meeting records are public under open meeting laws, so
  they're fetched even where robots.txt disallows them, always identified,
  rate-limited and logged
  ([ADR 0010](docs/adr/0010-robots-txt-and-public-records.md)).
- **Sandboxed**: every plugin runs in its own Dynamic Worker, whether bundled
  from this repository or written in the admin pages
  ([ADR 0011](docs/adr/0011-sandboxed-plugins-and-host-routing.md)). Which
  plugin a source uses, its settings, and which bodies it maps to are runtime
  data.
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

Cloudflare Workers can't run yt-dlp, YouTube often blocks datacenter IPs, and
downloading may break YouTube's terms. An admin-enrolled Mac transcription
worker is a deliberate local exception (ADR 0015). In order:

1. Existing captions (YouTube auto-captions, platform-provided captions)
2. The Internet Archive's MP3, when it has one
3. For a public YouTube recording with no Archive MP3 and the local worker
   engine selected, one video fetched directly by an updated worker
4. The body's own media host, which often exposes media files
5. Workers AI Whisper on audio the app is allowed to fetch, chunked for long
   meetings, within the monthly budget

[captions-from-a-worker.md](docs/research/captions-from-a-worker.md) settled the
routes: YouTube's API can't fetch another channel's captions and its other
endpoints break its terms, so captions come from the Internet Archive mirror
(Clackamas), DistrictView (NCSD backfill) and Zoom (Happy Valley), and Whisper
runs on Archive or body-hosted audio. The later
[ADR 0015](docs/adr/0015-local-worker-youtube-audio.md) expands only the local
Mac worker policy: it prefers Archive audio, fetches at most one public YouTube
video with `yt-dlp` when no MP3 exists, refuses playlists and private or
members-only content, and keeps no media.

Label transcripts as machine-generated and keep them distinct from official
records. Store timestamps. Allow corrections later. Never store video anywhere:
recordings are linked, and only transcript text is kept.

Transcripts from the Mac worker carry anonymous speaker labels ("Speaker 1",
"Speaker 2") from pyannote Community-1, stored with each line rather than in the
text ([ADR 0017](docs/adr/0017-speaker-labels.md)). Officials and staff are
named by software from what was said and from the meeting's agenda and minutes,
with a check mark when the two agree and "likely" when it's less certain; anyone
can suggest a correction, and public commenters are never named
([ADR 0021](docs/adr/0021-speaker-names.md)).

## Implementation

- Repo: Mise + PNPM monorepo (`apps/web`, `workers/ingest`, `packages/db`, plus
  `plugins/`, the plugins repository: `source-sdk`, `source-*`)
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
- Authentication: Better Auth (Kysely adapter), for admins only; its tables are
  ordinary migrations
  ([ADR 0007](docs/adr/0007-auth-schema-in-app-migrations.md))
- Persistence: Cloudflare D1, with SQLite FTS5 for search. Watch D1's
  per-database size limit as artifact versions and edit history grow.
- Query builder: Kysely with a D1 dialect
- Storage: Cloudflare R2 (raw payloads and document copies)
- Scheduling: Cron Triggers
- Background work: Cloudflare Queues; Workflows for multi-step jobs (fetch →
  transcribe → index)
- Plugin sandboxes: Cloudflare Dynamic Workers (Worker Loader)
- \[Future\] Vectorize for semantic search over transcripts
- Email: Cloudflare Email Service (`send_email` binding) behind a small sender
  interface, with Amazon SES or Resend as fallbacks; see
  [docs/research/email-provider.md](docs/research/email-provider.md)
- Design: GOV.UK design principles; meet WCAG 2.2 AA (checked by axe in the
  end-to-end tests)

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
  indexes them, and asks the Internet Archive to preserve them.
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

| Item                                                                                                                                                                                                                     | Est. / month | Basis                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | --------------------------------------------------- |
| [Workers Paid plan](https://developers.cloudflare.com/workers/platform/pricing/)                                                                                                                                         | $5           | Subscription; imports stay inside included usage    |
| [D1](https://developers.cloudflare.com/d1/platform/pricing/)                                                                                                                                                             | $0           | About 0.45 GB after the backfill; 5 GB included     |
| [R2](https://developers.cloudflare.com/r2/pricing/)                                                                                                                                                                      | $0           | Raw plugin payloads only, under the 10 GB free tier |
| [Workers AI transcription](https://developers.cloudflare.com/workers-ai/platform/pricing/)                                                                                                                               | $0           | 5–20 hours a month; inside the free daily Neurons   |
| [Queues](https://developers.cloudflare.com/queues/platform/pricing/), [Workflows](https://developers.cloudflare.com/workflows/reference/pricing/), [Browser Run](https://developers.cloudflare.com/browser-run/pricing/) | $0           | Inside included usage                               |
| [Email sending](https://developers.cloudflare.com/email-service/platform/pricing/)                                                                                                                                       | $0–$8        | $0 for the owner; about $7 at 1,000 subscribers     |
| **Total**                                                                                                                                                                                                                | **about $5** | **Cap $25; up to about $14 with 1,000 subscribers** |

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

## Decisions

- **Public use** includes reading records without an account and requesting
  tracking or proposing improvements with the appropriate role (ADR 0012).
- **Constraints**: $25/month and 1 hour/week are reference targets; they would
  change under a nonprofit.
- **Which bodies**: inclusive, limited to bodies subject to open meeting laws.
- **Data license**: CC-BY.
- **Commercial API use**: not for now.
- **Database**: D1 (Postgres considered and declined for cost and stack fit).
- **DuckDB**: left out for now.
- **Notifications**: email, alongside iCal/RSS feeds. Sent through Cloudflare
  Email Service
  ([docs/research/email-provider.md](docs/research/email-provider.md)). It's in
  beta and its terms say transactional only, so recheck before relying on it for
  a large public audience.
- **Legal basis**: each body records the law that makes it subject and which
  records that law requires
  ([docs/research/oregon-public-meetings-law.md](docs/research/oregon-public-meetings-law.md),
  [ADR 0008](docs/adr/0008-legal-basis.md)).
- **Transcription**: captions first, then Whisper within a monthly minutes
  budget
  ([docs/research/recordings-and-costs.md](docs/research/recordings-and-costs.md)).
- **Video**: never stored; recordings are linked.
- **robots.txt**: meeting records may be fetched where robots.txt disallows
  them, respectfully
  ([ADR 0010](docs/adr/0010-robots-txt-and-public-records.md)).
- **Translation**: left out for now.
- **Public records requests**: none; only already-published information.
