# Prior art: civic data models

Research for issue #7. It maps Open Civic Data (OCD) and Popolo onto the model
in [PLAN.md](../../PLAN.md) and skims four meeting-data projects for lessons.
The decisions that follow from it are in [docs/adr](../adr/), and the vocabulary
is in [GLOSSARY.md](../../GLOSSARY.md).

Read 2026-12-12 from each project's own repository (default branch) and
documentation, cited inline.

## Current activity

Checked from each repository's commit history on 2026-12-12.

| Project              | Repository                                                                                      | Last substantive change            | Status                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| OCD specs            | [opencivicdata/docs.opencivicdata.org](https://github.com/opencivicdata/docs.opencivicdata.org) | 2025 (build upkeep only since)     | Frozen. The event and division pages still carry a "mid-2014 refactor, may be out of date" warning. |
| OCD division IDs     | [opencivicdata/ocd-division-ids](https://github.com/opencivicdata/ocd-division-ids)             | Nov 2026                           | Active. Regular data updates from Google Civics contributors.                                       |
| Popolo               | [popolo-project/popolo-spec](https://github.com/popolo-project/popolo-spec)                     | Nov 2022 (added `Person.pronouns`) | Dormant but stable.                                                                                 |
| City Scrapers        | [City-Bureau/city-scrapers-core](https://github.com/City-Bureau/city-scrapers-core)             | Dec 2026                           | Active.                                                                                             |
| civic-scraper        | [biglocalnews/civic-scraper](https://github.com/biglocalnews/civic-scraper)                     | Dec 2026                           | README (Sept 2026): "no longer being publicly maintained … will remain open-source as a reference." |
| Councilmatic         | [datamade/django-councilmatic](https://github.com/datamade/django-councilmatic)                 | Jul 2024 (v3.3)                    | Quiet.                                                                                              |
| Council Data Project | [CouncilDataProject/cdp-backend](https://github.com/CouncilDataProject/cdp-backend)             | Dec 2023 (bot bumps to Mar 2024)   | Dormant.                                                                                            |

Only the OCD division IDs and City Scrapers are maintained enough to depend on.
Everything else is a reference.

## OCD and Popolo mapped to the plan's model

OCD types are from `docs.opencivicdata.org/data/*.rst`; Popolo classes are from
`popolo-spec/schemas/*.json`.

| Plan entity               | OCD                                                                                                                                                           | Popolo                                                                                                               | Where the plan extends them                                                                                                                                                                                                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Division**              | Division (`ocd-division/country:us/state:or/county:clackamas`)                                                                                                | Area                                                                                                                 | Used as-is: ID, name, plus the Census GEOID that the OCD CSVs already carry. No boundaries in v1.                                                                                                                                                                                                                                     |
| **Jurisdiction**          | Jurisdiction (`ocd-jurisdiction/<division>/<classification>`; classifications `government`, `legislature`, `executive`, `school_system`, `transit_authority`) | (none)                                                                                                               | OCD allows one jurisdiction per division and classification. Special districts governed by the county board (Housing Authority, NCPRD, WES) share the county's division, so the app gives jurisdictions its own IDs and keeps the OCD jurisdiction ID only as an external identifier. Adds the legal basis for open-meeting coverage. |
| **Body**                  | Organization (`classification`: legislature, executive, upper, lower, party, committee, commission, corporation, agency, department; `parent_id`)             | Organization (`founding_date`, `dissolution_date`, `other_names` with dates, `parent_id`, `area_id`)                 | Popolo dates and dated other names cover created, renamed and dissolved. Merges and successions are an extension (body-to-body relations). A body belongs to a jurisdiction without being inside it, e.g. C4.                                                                                                                         |
| **Meeting**               | Event (`status`: cancelled, tentative, confirmed, passed; `timezone`; `all_day`; `participants`)                                                              | Event (`organization_id`, single)                                                                                    | Both tie an event to bodies loosely (OCD via participants, Popolo via one `organization_id`). The plan makes meeting ⇄ body an explicit many-to-many. Adds `rescheduled` with a link to the new meeting, closed sessions with their legal authority, and coverage expectations.                                                       |
| **AgendaItem**            | Event `agenda[]` (`order` like `"1.1.2"`, `description`, `classification`, `subjects`, `related_entities`, `media` with `offset`)                             | (none)                                                                                                               | OCD agenda items are nested JSON with no identity. The plan gives each item a stable ID, and adds a **Matter** that links items recurring across meetings (OCD's `related_entities` of type `bill` is the closest thing).                                                                                                             |
| **Artifact**              | Event `documents[]` (`note`, `date`, `media_type`, `url`, `links[]`) and `media[]` (`note`, `date`, `offset`, `links[]`)                                      | (none)                                                                                                               | OCD documents and media are untyped by purpose and unversioned. The plan adds a type (agenda, packet, minutes, …), version history with content hashes and retrieval times, and draft → approved minutes.                                                                                                                             |
| **Person**                | Person                                                                                                                                                        | Person                                                                                                               | Used as-is (name, other names, links).                                                                                                                                                                                                                                                                                                |
| **Membership**            | Membership                                                                                                                                                    | Membership (`person_id`, `organization_id`, `post_id`, `role`, `label`, `on_behalf_of_id`, `start_date`, `end_date`) | Used as-is. `on_behalf_of` fits C4, where city officials sit for their city. Posts (seats) are deferred.                                                                                                                                                                                                                              |
| **Source**                | `sources[]` on every object (`url`, `note`)                                                                                                                   | `sources[]`                                                                                                          | OCD and Popolo only record the URL a record came from. The plan adds the plugin, its per-body config, and per-field provenance.                                                                                                                                                                                                       |
| **ImportRun**             | (none; pupa logs runs outside the data)                                                                                                                       | (none)                                                                                                               | Extension.                                                                                                                                                                                                                                                                                                                            |
| **RawPayload**            | (none)                                                                                                                                                        | (none)                                                                                                               | Extension.                                                                                                                                                                                                                                                                                                                            |
| **PressItem / PressLink** | Event `links[]` is the nearest                                                                                                                                | (none)                                                                                                               | Extension.                                                                                                                                                                                                                                                                                                                            |
| **Transcript**            | Event `media[].links[].text`                                                                                                                                  | Speech (a person's utterance)                                                                                        | An artifact type. Popolo Speech is a later fit for speaker-segmented transcripts.                                                                                                                                                                                                                                                     |
| **Decision (future)**     | Bill, VoteEvent                                                                                                                                               | Motion, VoteEvent, Count, Vote                                                                                       | Matter now, Motion and VoteEvent when decision tracking lands.                                                                                                                                                                                                                                                                        |
| **Extras**                | `extras` (free JSON) on every object                                                                                                                          | (none)                                                                                                               | Used as-is, with namespaced keys.                                                                                                                                                                                                                                                                                                     |
| **External IDs**          | `identifiers[]` (`scheme`, `identifier`)                                                                                                                      | `identifiers[]`                                                                                                      | Used as-is, as a table keyed by scheme.                                                                                                                                                                                                                                                                                               |

### Identifiers for the initial bodies

From `ocd-division-ids/identifiers/country-us.csv` and its Census and NCES
mappings:

| Place                              | OCD division ID                                                                           | Census GEOID                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------- |
| Clackamas County                   | `ocd-division/country:us/state:or/county:clackamas`                                       | `41005`                                  |
| City of Happy Valley               | `ocd-division/country:us/state:or/place:happy_valley`                                     | `4132050`                                |
| North Clackamas School District 12 | `ocd-division/country:us/state:or/county:clackamas/school_district:north_clackamas_sd_12` | `4108830` (Census school district GEOID) |

The special districts that meet with the county board (Housing Authority, North
Clackamas Parks and Recreation District, Water Environment Services) have no OCD
division.

## Lessons from meeting-data projects

### City Scrapers

From `city_scrapers_core/constants.py`, `items.py`, `spiders/spider.py`,
`pipelines/diff.py`.

- **Statuses** are OCD's: `cancelled`, `tentative`, `confirmed`, `passed`.
  `passed` is inferred from the clock. A title or text containing "cancel",
  "rescheduled" or "postpone" makes the meeting `cancelled`, so a rescheduled
  meeting loses its link to the new date.
- **`closed_to_public`** is a boolean on the meeting, for executive sessions.
- **Classifications**: Advisory Committee, Board, City Council, Commission,
  Committee, Forum, Police Beat, Not classified. These classify the body, but
  are stored on the meeting.
- **IDs** are `<spider>/<YYYYMMDDHHMM>/<agency id or x>/<title_slug>`: a
  corrected start time or title makes a new meeting.
- **Links** are untyped `{href, title}` pairs.
- **Diff pipeline**: meetings that drop out of a feed while still upcoming are
  marked cancelled. A guard skips this when the new scrape has under half of the
  previous upcoming meetings (minimum 3), since a broken scraper looks like mass
  cancellation. That's the plan's "returns zero items" alert in another form.

### civic-scraper

From `civic_scraper/base/asset.py` and `constants.py`.

- **Asset types**: `agenda`, `minutes`, `audio`, `video`, `agenda_packet`,
  `captions`. Close to the plan's list, minus draft minutes, attachments and
  transcripts.
- Each asset records `content_type` and `content_length` from HTTP headers,
  `scraped_by` (library version), and a `meeting_id` built from platform,
  subdomain and the platform's own ID.
- Assets are flat rows with no meeting entity and no versions.
- Platform coverage: CivicClerk, CivicPlus, Digital Towpath, Granicus, Legistar,
  PrimeGov. Useful as parsing references for our plugins.

### Councilmatic

From `councilmatic_core/models.py`.

- A thin layer over OCD's Django models (Person, Organization, Post, Membership,
  Event, Bill). Events keep OCD's agenda items, documents and media as child
  tables.
- Legislation-first: the Bill (a Legistar matter) is the main object, and
  meetings hang off it. That fits Legistar cities, less so custom county sites.

### Council Data Project

From `cdp_backend/database/models.py`.

- **Event → one Body** (`body_ref`, required). No joint sessions.
- **Session**: one event can have several recordings, each with `video_uri`,
  `caption_uri`, start and end offsets, and a content hash. Our meetings need
  the same (recesses, split videos), as several video artifacts in order.
- **Transcript** records its `generator` and `confidence`, kept apart from
  official records.
- **MinutesItem** is reusable across events, joined by **EventMinutesItem**
  (`index`, `decision`). **Matter** and **MatterStatus** track legislation over
  time. This is the stable-agenda-item idea.
- **IDs** are SHA-256 hashes of each model's key fields, e.g. Event =
  `(body_ref, event_datetime)`. Deterministic, but a corrected start time makes
  a new event. Same flaw as City Scrapers.

## What carries into the decisions

1. Borrow OCD and Popolo names and shapes. Don't adopt their storage format or
   ID scheme for app entities. →
   [ADR 0001](../adr/0001-borrow-civic-vocabulary.md)
2. Never derive an entity's ID from fields that can be corrected (start time,
   title). Keep source keys separately. → [ADR 0002](../adr/0002-identifiers.md)
3. Keep `rescheduled` distinct from `cancelled`, and don't infer `held` from the
   clock. → [ADR 0003](../adr/0003-meetings-and-bodies.md)
4. Type and version artifacts; allow several of one type per meeting. →
   [ADR 0004](../adr/0004-typed-versioned-artifacts.md)
5. Separate the agenda item (one appearance) from the matter (the recurring
   subject). → [ADR 0005](../adr/0005-agenda-items-and-matters.md)
6. Guard against scrapers that silently return nothing before treating missing
   records as removed. → noted for the import pipeline (#18).
