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

## Meetings and their records

**Meeting**: One convening of one or more **Bodies** at a time and place. A
joint session of two **Bodies** is one **Meeting**. _Avoid_: Event, session,
hearing (as the general term)

**Meeting status**: Whether a **Meeting** is scheduled, held, cancelled, or
rescheduled. A **Meeting** is held only when a source or an **Artifact** shows
it. _Avoid_: Passed, confirmed, tentative

**Closed session**: A **Meeting**, or part of one, that the public may not
attend, usually citing the law that allows it. Oregon calls these executive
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

## Press

**Press item**: A news article about public business, stored as a link and
metadata, never as text. Not an **Artifact**. _Avoid_: Article, story, coverage

**Press link**: A connection from a **Press item** to a **Meeting**, **Agenda
item** or **Body** it covers.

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

**Reader**: Someone with an account, which needs no email address. Signs in with
a **Passkey** or a **Recovery code**. Can report problems and wrong links,
suggest speakers' names or request tracking, and sees any email updates in one
place. Email updates themselves need no account. _Avoid_: User, member,
subscriber (for the account)

**Favorite**: A **Body** someone with an account keeps on their own list, which
only they see. _Avoid_: Follow (that means calendars and feeds), subscription,
bookmark

**Notification**: A message a browser shows about someone's **Favorites**, on
each device where they turned that on. _Avoid_: Alert (an import failing),
notice (an email update), push

**Saved item**: A meeting, or a **Moment** in one, that someone with an account
keeps on their own list, which only they see. _Avoid_: Bookmark, favorite

**Moment**: One paragraph of a transcript, named by the transcript and the time
it starts. _Avoid_: Clip, timestamp, highlight

**Saved search**: Words and filters someone with an account keeps, to run again
and see what's new. Only they see it. _Avoid_: Alert (nothing is sent),
subscription

**Contributor**: A **Reader** an admin trusts to suggest any kind of change, and
more of them. Their changes wait for an admin, like a Reader's. _Avoid_: Editor,
volunteer (as a role)

**Admin**: Someone who can change anything, approve **Proposals**, and use the
admin tools. _Avoid_: Moderator (as a role; it names a **Provenance** setter)

**Proposal**: A change or problem someone with an account sends, waiting for an
admin. A **Reader** can suggest speakers' names and report problems or wrong
links; a **Contributor** can suggest other changes too. Shown to people as a
"suggestion" or "report". _Avoid_: Edit request, ticket

**Passkey**: A key kept on a person's device that signs them in with their
fingerprint, face or screen lock. _Avoid_: Security key, biometric login

**Recovery code**: The 25 characters that sign a **Reader** or **Contributor**
in without a **Passkey**, as often as needed. Admins have backup codes instead.
_Avoid_: Backup code, password

**Account name**: The random words and number an account without an email
address is known by, such as "Quiet Heron 4821". _Avoid_: Username, handle

**Deleted account**: What is left of an account whose suggestions or corrections
remain after its owner deleted it: a random ID, with no name, address or way to
sign in. _Avoid_: Deactivated account, suspended account

**Second factor**: A code an **Admin** enters after their password, from an
authenticator app or a backup code. _Avoid_: 2FA, two-step verification

**Connected app**: An AI app an **Admin** lets use the site through the admin
MCP server. _Avoid_: Client, integration, connector

**Approval**: An **Admin**'s one-time permission for a change a **Connected
app** asked for. _Avoid_: Confirmation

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
| **Press item**        | In the news                                                                                                                   |
| **Source** (URL)      | Official page; official website                                                                                               |

Admin pages may use the terms above.
