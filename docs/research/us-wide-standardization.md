# Standardizing for public bodies anywhere in the US

<!-- cspell:ignore webapi eventitems lacity Municode Scrapy iqm2 escribemeetings municodemeetings primegov civicclerk highbond civicweb boarddocs Swagit tldrgov -->

Hunter asked (2026-12-13) for the app to be ready for use across the US, with
standardized pieces and as little custom work per body as possible. This is an
audit of what is specific to Oregon or to one body today, a survey of the
meeting platforms most US bodies use and of prior art, and a phased proposal.
Phases 1–3 are built; see [What was built](#what-was-built-2026-12-13) and
ADR 0011.

Checked 2026-12-13.

## Summary

The data model is already mostly national: places are OCD divisions, legal
authorities and artifact rules are scoped to a division (ADR 0008, 0009), and
each source maps vendor body codes to bodies through `source_body`. What is
local is the plumbing around it:

1. **Adding a body takes a migration.** Jurisdictions, bodies, sources and body
   mappings are seeded in SQL. That doesn't scale to thousands of bodies.
2. **Two of three plugins are partly body-specific.** Clackamas County's plugin
   is a scraper for one county's Drupal site, with its joint bodies hard-coded.
   BoardBook's config carries one district's YouTube channel.
3. **Some Oregon assumptions are in code**: closed-session citations are parsed
   only when they look like `ORS 192.660(…)`, the body page says "Oregon's
   Public Meetings Law", the site formats times in `America/Los_Angeles`, and
   plugins default to that zone.
4. **Identifiers aren't namespaced per tenant.** `external_identifier` is unique
   on `(scheme, value)` across the whole database, and Diligent Community emits
   bare portal IDs (`diligent-community:meeting` / `123`). A second Diligent
   town's meeting 123 would be matched to Happy Valley's meeting and merged into
   it. This is a correctness bug that only appears with a second tenant.
5. **Legal basis is researched per body.** Division rules apply only to bodies
   with a recorded legal basis, which someone has to research and enter by hand.
   At thousands of bodies, most would never get one.

The recommendation: one plugin per vendor platform, configured entirely by data;
a guided "add a government" flow in the admin UI that detects the platform from
a URL and lists its bodies; a per-state legal profile with legal basis inferred
for governing bodies; and custom code only for government-built websites and
one-off backfills.

## Audit: what is local today

| Area                          | Where                                                       | Local assumption                                                                    | Proposed change                                                                                                             |
| ----------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Jurisdictions, bodies, people | migrations 0003, 0005                                       | Seeded by SQL with fixed TypeIDs                                                    | Created in the admin UI; migrations hold schema only                                                                        |
| Sources and body mappings     | migration `20261213044500_real_sources`                     | Seeded by SQL; one mapping row per vendor code per source                           | Created by the onboarding flow from the platform's own body list                                                            |
| Jurisdiction kinds            | `jurisdiction.classification`                               | county, city, school_district, special_district                                     | Add `state`, `township`, `regional` (councils of governments, Metro-style bodies), `tribal`                                 |
| Closed-session citations      | `workers/ingest/src/upsert.ts` (`parseCitations`)           | Only `ORS n.n(…)`                                                                   | Per-state citation patterns from data; unmatched text kept verbatim                                                         |
| Body page copy                | `apps/web/app/pages/bodies/[id]/[[slug]].vue`               | "Oregon's Public Meetings Law"                                                      | The state's act name from its legal profile                                                                                 |
| Site time zone                | `apps/web/app/utils/labels.ts` (`siteTimeZone`)             | All times shown in Pacific time                                                     | Each meeting in its own zone (already stored); relative dates from the viewer's                                             |
| Plugin time zones             | `timeZone` defaults in each plugin config                   | Default `America/Los_Angeles`                                                       | No default: the host passes the jurisdiction's zone                                                                         |
| Clackamas plugin              | `plugins/source-clackamas-county`                           | One county's site; joint bodies (Housing Authority, WES, NCPRD) are regexes in code | Keep as a custom-site plugin; move joint-body routing to host-level `bodyRules` config                                      |
| BoardBook plugin              | `plugins/source-boardbook` config                           | `youtube.channelId` and title text for one district's recordings                    | Move to a separate, platform-neutral recordings step configured per body                                                    |
| Diligent identifiers          | `plugins/source-diligent-community/src/config.ts`           | Portal IDs unique only within one portal                                            | Qualify every identifier with the tenant (portal host, Legistar client, BoardDocs site)                                     |
| NCSD recordings backfill      | `workers/ingest/src/districtview*.ts`, `transcripts-run.ts` | Runs in the core transcript cron for one district                                   | Keep, but as an optional, data-driven backfill job, not part of every run                                                   |
| Internet Archive captions     | `workers/ingest/src/captions.ts`                            | Generic (looks up any YouTube ID)                                                   | No change                                                                                                                   |
| Legal authorities and rules   | migrations 0003, 0004, 0008                                 | Oregon only, by design                                                              | Per-state profiles; rules added state by state                                                                              |
| Polite fetch rate limit       | `packages/source-sdk/src/polite/rate-limit.ts`              | In memory, per run; safe while one run touches each host                            | A per-host limiter shared across runs (a Durable Object), since thousands of tenants share hosts like `webapi.legistar.com` |

## US meeting platforms

Most local governments publish through a small number of vendors, and each
vendor serves every tenant from the same software. One plugin per vendor, with a
tenant key and body codes in config, covers all of a vendor's customers.

| Platform                                      | Typical users                      | Tenant key in URL                                          | Machine-readable access                                                                               | Notes                                                                                                                                  |
| --------------------------------------------- | ---------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Legistar (Granicus)                           | Large cities and counties          | `{client}.legistar.com`                                    | Public REST/OData API, `webapi.legistar.com/v1/{client}/events`, `/bodies`, `/eventitems`, `/matters` | Richest data (agenda items, matters, votes). Some clients require a token. Our sandbox got an Akamai 403: probe from the Worker first. |
| Granicus (ViewPublisher, IQM2/Meeting Portal) | Cities, counties                   | `{client}.granicus.com`, `{client}.iqm2.com`               | HTML listing pages and RSS per view                                                                   | Also hosts video (link only). civic-scraper had a Granicus scraper.                                                                    |
| CivicPlus AgendaCenter                        | Many small cities and counties     | `/AgendaCenter` on the government's CivicPlus site         | HTML listing, RSS (`RSSFeed.aspx?ModID=65`)                                                           | Very common among small governments. Our sandbox got "bot-inappropriate-url" 403s.                                                     |
| CivicClerk (CivicPlus)                        | Cities, counties                   | `{tenant}.portal.civicclerk.com`                           | JSON API behind the portal (`{tenant}.api.civicclerk.com/v1/Events`, per civic-scraper)               | Not yet probed.                                                                                                                        |
| PrimeGov                                      | Cities (e.g. Los Angeles)          | `{tenant}.primegov.com`                                    | JSON: `/api/v2/PublicPortal/ListUpcomingMeetings`, `ListArchivedMeetings?year=`                       | Probed: `lacity.primegov.com` answers JSON from our sandbox.                                                                           |
| BoardDocs (Diligent)                          | School districts                   | `go.boarddocs.com/{state}/{district}/Board.nsf`            | JSON: POST `BD-GetMeetingsList?open` with a committee ID; agenda HTML per meeting                     | Very common for schools. Our sandbox got a CloudFront 403.                                                                             |
| BoardBook Premier (Tyler)                     | School districts                   | `meetings.boardbook.org/Public/Organization/{org}`         | HTML                                                                                                  | Plugin exists (NCSD).                                                                                                                  |
| Diligent Community / iCompass CivicWeb        | Cities, counties                   | `{tenant}.community.highbond.com`, `{tenant}.civicweb.net` | JSON API behind the portal                                                                            | Plugin exists (Happy Valley); needs tenant-qualified IDs.                                                                              |
| eSCRIBE                                       | Cities (common in Canada, some US) | `pub-{tenant}.escribemeetings.com`                         | JSON calendar endpoint behind the portal                                                              | Not yet probed.                                                                                                                        |
| Municode Meetings (CivicPlus)                 | Cities                             | `{tenant}.municodemeetings.com`                            | Public API (per tldrgov, which covers it with Legistar)                                               | Not yet probed.                                                                                                                        |
| YouTube, Zoom, Granicus/Swagit video          | Recordings for any of the above    | Channel ID, share links                                    | YouTube channel Atom feed; captions via the Internet Archive (see captions-from-a-worker.md)          | Recordings are linked, never stored (Hunter's policy). Matched to meetings by body and date.                                           |
| Generic iCalendar or RSS feed                 | Bodies on their own CMS            | Feed URL                                                   | iCal / RSS                                                                                            | Cheap fallback that gets meetings and dates; documents only when the feed links them.                                                  |

Reachability is the biggest unknown. Three of five vendors refused requests from
this research sandbox. The #35 captions spike showed the production Worker can
reach hosts the sandbox can't, so each new plugin starts with a probe from the
Worker, as #35 did.

## Prior art

- **civic-scraper** (Big Local News): one scraper per platform (CivicPlus,
  CivicClerk, Granicus, Legistar, PrimeGov), and a site is just its URL. This is
  the model to copy. Agenda Watch ran on it and listed more than 90,000 agency
  sites to cover; it reached a handful of regions before the project stopped
  being publicly maintained (Sept 2026). Its lesson: platform coverage is easy,
  while finding and mapping each agency's bodies is the long tail.
- **City Scrapers** (City Bureau): one Scrapy spider per agency, with a
  `LegistarSpider` base class. Still maintained, but per-agency code is what
  Hunter wants to avoid; useful as a reference for parsing details.
- **Council Data Project**: one Legistar-based scraper configured per city
  instance. Dormant.
- **tldrgov**: covers Legistar and Municode Meetings through their public APIs
  and says a city on a supported platform can be added within a day.
- **OCD division IDs**: already our place keys (ADR 0002) and actively
  maintained; they include states, counties, places and many school districts,
  so the whole US list can be loaded rather than hand-entered.

## Proposal

### 1. Platform plugins configured by data

Plugins stay code, but one per vendor platform rather than per body. A body is
added by config only. The SDK gains:

- **`detect(url)`**: given a pasted URL, returns the settings for that tenant
  (or nothing). The admin UI tries each plugin in turn.
- **`listBodies(config)`**: the platform's own list of bodies or committees,
  with their codes, so mappings are picked from a list rather than typed.
- **Tenant-qualified identifiers**: every scheme a plugin emits includes the
  tenant (`diligent-community:happyvalleyor.community.highbond.com:meeting`),
  and the conformance suite checks it. Existing Happy Valley identifiers are
  rewritten by migration.
- **Host-level body routing**: the `bodyRules` idea from BoardBook (title or
  section text → body code) moves into the host for every source, replacing the
  Clackamas joint-body regexes and BoardBook's own copy.
- **Recordings as their own step**: a body lists recording channels (YouTube
  channel, Zoom links in minutes, Granicus video); a shared matcher pairs them
  with meetings by body and date, for any platform.
- **No time zone defaults**: the host passes the jurisdiction's zone.

New plugins, in order of expected reach: Legistar, CivicPlus AgendaCenter,
BoardDocs, Granicus, PrimeGov, CivicClerk, eSCRIBE, Municode Meetings, and a
generic iCal/RSS feed. Each starts with a probe from the production Worker.

### 2. Adding a government without code

An admin "Add a government" flow:

1. Search the place from the loaded OCD divisions (all US states, counties,
   places and school districts, with Census GEOIDs), pick the kind of
   government, and confirm its time zone.
2. Paste its meetings page URL. A plugin detects the platform and fills the
   settings; if none matches, the flow offers the generic feed plugin or flags
   the government as needing a custom plugin.
3. Pick which of the platform's bodies to track. The flow creates the
   jurisdiction, bodies, source and mappings, infers their legal basis (below),
   and queues a backfill from a chosen start date.

Migrations go back to holding schema only. The existing seeds stay as they are.
A YAML export and import of a government's setup can follow later, for review
and outside contributions, without being needed now.

### 3. A legal model for every state

ADR 0008 and 0009 already scope authorities and rules to a state division, so
the tables stay. Added:

- **A legal profile per state**: the open meetings act's name, main citation and
  official link, and the citation patterns used to recognize its closed-session
  provisions. All 50 states and DC are seeded with name and citation, marked
  unverified; Oregon's existing research marks it verified.
- **Inferred legal basis**: the governing body of a county, city, school
  district or special district is presumed subject to its state's act. The
  onboarding flow records that basis with an `inferred` status, so the state's
  rules apply at once and the UI says the basis is presumed, not checked.
  Advisory bodies and committees still need a person to check, as today.
- **Rules added state by state**: until a state's notice, minutes and recording
  rules are researched, its bodies are judged by the app's default expectations
  (already in ADR 0009), which apply everywhere.
- **Citations as data**: plugins pass closed-session citations as written; the
  host normalizes those matching the state's patterns and keeps the rest as
  text, never dropping them.

### 4. What custom code remains

- **Government-built websites** (like Clackamas County's Drupal site): one
  plugin each, only when there's no vendor platform and no usable feed. A
  configurable HTML plugin (CSS selectors and date formats in settings) could
  absorb some of these later; it isn't worth building until several such sites
  are queued.
- **One-off backfills** (like DistrictView for NCSD): kept as optional jobs.
- **State legal research**: data, not code, but it is still per-state work.
- **The vendor plugins themselves**: about ten cover most US local governments.

### 5. Scale concerns to settle before onboarding many bodies

- A per-host rate limiter shared across concurrent runs (one Durable Object per
  host), so a thousand Legistar tenants don't hit one API host at once.
- D1's 10 GB database limit: agenda text and search index grow with every body;
  measure per-body size after the first platform plugin lands.
- The import cron queues every enabled source at each tick; spread sources
  across ticks once there are hundreds.

## Phases

| Phase | Work                                                                                                                                                                                    | Size        |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1     | Remove Oregon assumptions: tenant-qualified identifiers (bug fix), state legal profiles for 50 states and DC, citation patterns as data, body page copy, time zones, jurisdiction kinds | Small       |
| 2     | SDK `detect` and `listBodies`, host-level `bodyRules`, recordings step; refit the three existing plugins                                                                                | Medium      |
| 3     | Load US divisions; "Add a government" admin flow; inferred legal basis                                                                                                                  | Medium      |
| 4     | New vendor plugins, one at a time, each after a Worker probe: Legistar first                                                                                                            | Medium each |
| 5     | Shared per-host rate limiter; cron spreading; D1 size check                                                                                                                             | Small       |

Phase 1 fixes a real bug and touches no plugin interfaces, so it can start on
its own. Phases 2 and 3 change the plugin contract and the admin UI, which is
the larger refactor.

## What was built (2026-12-13)

Hunter approved phases 1 to 3 in one go, and folded a sandboxed plugin runtime
with code kept in the database into phase 2. ADR 0011 records the decisions; in
short:

- **Phase 1.** Record identifiers carry the plugin's tenant
  (`boardbook:1564:meeting`), with existing rows rewritten by migration.
  `@pma/legal` holds every state's open meetings act (Oregon verified, the rest
  marked unverified) and citation styles. Jurisdictions have a time zone and
  US-wide kinds; body pages name their own state's act.
- **Phase 2.** Plugins run as Dynamic Workers behind the polite fetch; admins
  write, test and activate plugin code at `/admin/plugins`. Diligent and
  BoardBook gained `detect` and `listBodies`. Body routing by title and YouTube
  recording matching moved from BoardBook to the host (source title rules,
  `/admin/recordings`).
- **Phase 3.** `/admin/governments/new` adds a government from a state, a kind,
  a name and a platform address, with a presumed legal basis for its governing
  body. Divisions are minted on demand from OCD conventions rather than loaded
  from the Census in bulk: a bulk load would add tens of thousands of rows the
  app never shows, and the admin can still type an exact ID.

Not done here: plugins pass `timeZone` in their settings (the flow fills it from
the government), so there is no `ctx.timeZone` yet; Clackamas County's
joint-body patterns stay in its custom plugin; phases 4 and 5 are unchanged.
