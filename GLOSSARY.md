# Public Meetings

The language for tracking public bodies, their meetings, and the records those
meetings produce. Terms follow Open Civic Data and Popolo where they have one
(see [docs/adr/0001](docs/adr/0001-borrow-civic-vocabulary.md)).

## Places and governments

**Division**: A geographic area, such as a county, city or school district,
identified by its Open Civic Data division ID. _Avoid_: Area, region, geography

**Jurisdiction**: A government with legal authority over a **Division**, such as
a county, a city, a school district, or a special district. _Avoid_: Government
(alone), agency, municipality

**Directory listing** means a government identified by its Census unit ID. A
listing can link to a **Jurisdiction** even when meeting imports are off.

**Tracking request** means a reader's request to follow a named **Body** in a
**Directory listing**. Reviewing the request and enabling a **Source** are
separate decisions.

**Body**: A group that holds **Meetings** under open meeting law, such as a
council, board, commission or committee. Belongs to one **Jurisdiction**.
_Avoid_: Organization, committee (as the general term), group

**Legal basis**: The law that makes a **Body** subject to open meeting
requirements, and so the reason it is tracked.

**Legal authority**: One citable provision of law, such as `ORS 192.660(2)(e)`,
that a **Legal basis** or a **Closed session** cites. _Avoid_: Statute (alone),
rule, code section

**Person**: An individual who serves on, or appears before, a **Body**. _Avoid_:
Official, member (as the general term), legislator

**Membership**: A **Person**'s seat on a **Body** for a span of time, with their
role, and the **Jurisdiction** they sit on behalf of when it differs from the
**Body**'s. _Avoid_: Role, term, appointment

## Meetings and their records

**Meeting**: One convening of one or more **Bodies** at a time and place. A
joint session of two **Bodies** is one **Meeting**. _Avoid_: Event, session,
hearing (as the general term)

**Meeting status**: Whether a **Meeting** is scheduled, held, cancelled, or
rescheduled. A **Meeting** is held only when a source or an **Artifact** shows
it. _Avoid_: Passed, confirmed, tentative

**Closed session**: A **Meeting**, or part of one, that the public may not
attend, held under a cited legal authority. Oregon calls these executive
sessions. _Avoid_: Private meeting

**Agenda item**: One entry on one **Meeting**'s agenda. _Avoid_: Minutes item,
agenda entry

**Matter**: A subject that comes before **Bodies** across several **Meetings**,
such as an application, ordinance or contract, linking its **Agenda items**.
_Avoid_: Bill, legislation, file, issue

**Artifact**: A published record of a **Meeting**, of one type: agenda, packet,
minutes, attachment, video, audio, or transcript. _Avoid_: Document, asset,
media, file

**Artifact version**: One retrieved state of an **Artifact**. Draft and approved
minutes are two versions of one **Artifact**. _Avoid_: Revision, copy

**Packet**: The full set of materials distributed before a **Meeting**, usually
the agenda with staff reports and attachments. _Avoid_: Agenda packet, board
packet

**Minutes**: The official written record of a **Meeting**, whatever the **Body**
calls it (for example "notes").

**Transcript**: A text record of what was said at a **Meeting**, labeled by
origin: official, platform captions, or machine-generated. _Avoid_: Captions (as
the general term)

**Speaker label**: The number ("Speaker 2") a diarizer gives one voice in a
machine **Transcript**, counted in order of first speech. It says who is talking
apart from the others, not who they are. _Avoid_: Speaker name

**Speaker name**: Who a **Speaker label** belongs to: an official or staff
member, worked out by software ("matched" when the meeting's words and records
agree, otherwise "likely") or confirmed by a person. A member of the public is a
"public commenter" and never has one. _Avoid_: Identity, attribution

**Coverage**: Which expected **Artifacts** exist for each **Meeting** of a
**Body**, and which are missing.

**Artifact rule**: Which **Artifacts** a **Meeting** should have, by when and
why: `required` by a **Legal authority**, `expected` from the **Body**'s
practice, or `voluntary` (never a gap). **Coverage** judges each meeting by
these and a default that expects every kind. _Avoid_: Requirement (alone),
policy

## Press

**Press item**: A news article about public business, stored as a link and
metadata, never as text. Not an **Artifact**. _Avoid_: Article, story, coverage

**Press link**: A connection from a **Press item** to a **Meeting**, **Agenda
item**, **Body** or **Person** it covers.

## Data collection

**Source**: One configured way of collecting a **Body**'s data: a **Plugin**
plus its settings. A **Body** can have several over time. _Avoid_: Feed,
scraper, integration

**Plugin**: A package that knows how to read one platform or website and return
normalized records. _Avoid_: Scraper, adapter, connector

**Import run**: One execution of a **Source**, with its outcome, counts, errors,
and the **Plugin** version used. _Avoid_: Job, sync, crawl

**Raw payload**: The untouched response a **Plugin** read, kept so records can
be re-derived without fetching again. _Avoid_: Cache, snapshot

**External identifier**: How a **Source** or standard refers to a record, as a
scheme and value. _Avoid_: Source ID, foreign key

**Provenance**: Who set a value (a **Plugin**, a user, or a moderator) and when.

**Extras**: Fields specific to one platform or **Jurisdiction**, kept on a
record until enough **Sources** share them to deserve a real field.

## People and contributions

**Reader**: Someone signed in by email link. Sees their email updates in one
place and can report problems or request tracking. Email updates themselves need
no account. _Avoid_: User, member, subscriber (for the account)

**Contributor**: A **Reader** an admin trusts to suggest changes. Their changes
wait for an admin. _Avoid_: Editor, volunteer (as a role)

**Admin**: Someone who can change anything, approve **Proposals**, and use the
admin tools. _Avoid_: Moderator (as a role; it names a **Provenance** setter)

**Proposal**: A change a **Contributor** asks for, or a problem a **Reader**
reports, waiting for an admin. Shown to people as a "suggestion" or "report".
_Avoid_: Edit request, ticket

**Audit event**: One change or decision by a person, kept forever. Corrections
shown on a page come from these. _Avoid_: Log entry, history row

## Words on the site

The terms above are for code and docs. Pages, emails and feeds use plain words
instead; labels live in `apps/web/app/utils/labels.ts`.

| Term above            | On the site                                                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Jurisdiction**      | Place                                                                                                                         |
| **Division**          | Area                                                                                                                          |
| Kind (classification) | Type                                                                                                                          |
| **Body**              | Its own name. Generic slots say what it does ("Held by", "Who meets here"); "public body" only where a noun can't be avoided. |
| **Artifact**          | Record (agendas, agenda packets, minutes, recordings, transcripts); "document" only for a file                                |
| **Packet**            | Agenda packet                                                                                                                 |
| **Coverage**          | Missing records                                                                                                               |
| **Closed session**    | "Closed to the public" (tag); closed session (text). Never Oregon's "executive session"                                       |
| **Matter**            | Topic                                                                                                                         |
| **Membership**        | Serves on; seat                                                                                                               |
| **Legal basis**       | Why its meetings are public                                                                                                   |
| **Press item**        | In the news                                                                                                                   |
| **Source** (URL)      | Official page; official website                                                                                               |

Admin pages may use the terms above.
