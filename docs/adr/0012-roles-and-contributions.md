# Four roles; contributions are proposals an admin approves, shown in place

Status: proposed (Hunter, 2026-12-13). Nothing here is built yet.

Until now the site had two kinds of visitor: anonymous people, who read, and one
admin, who changes things under `/admin` (ADR 0007). Hunter wants editing to
appear in the ordinary pages, to whoever is allowed to do it, and to let people
other than the admin help (2026-12-13). PLAN.md already left room for this:
per-field provenance with `user` and `moderator` setters and a `locked` flag
(ADR 0006), so a human correction survives the next import.

## Roles

A visitor has exactly one role. Each role can do everything the one above it
can.

| Role            | Who                                          | Can                                                                                                               |
| --------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **public**      | Anyone, not signed in                        | Read everything, search, use feeds, subscribe to email alerts (double opt-in, as today).                          |
| **reader**      | Signed in with an email link                 | See and manage all their alerts on one page; report a problem on a page; ask to become a contributor.             |
| **contributor** | A reader an admin promoted                   | Propose changes (below). Each waits for an admin. Sees the state of their own proposals.                          |
| **admin**       | Promoted by another admin, or `admin:create` | Everything: approve or reject proposals, edit directly, manage people's roles, and the tools in `/admin` (below). |

The role is `auth_user.role`, which already exists. Its values become `reader`,
`contributor` and `admin`; `public` is the absence of a session, never stored.
The column's default changes from `user` to `reader`, and a migration renames
existing `user` rows. A `suspended_at` column (with a reason) stops a person
from signing in or proposing without deleting their history.

What each role may do is one function, `can(user, action, target?)`, in
`@pma/auth`, unit-tested as a table of role × action. Server routes call it;
pages call it through a `useViewer()` composable that the server fills once per
request, so a page renders the right controls without a flash. Hiding a button
is a convenience: every write checks `can()` on the server.

## How readers sign in

Subscribing stays account-free: an email address, a confirmation link, a
one-click unsubscribe, as today (#32). Nothing about alerts requires signing in.

Signing in is by **email link** (Better Auth's `magicLink` plugin, sent through
`@pma/email`), with no password to set, forget or leak. The first sign-in with
an address creates a `reader` account. Because subscriptions are keyed by email,
a reader's alerts page simply lists the confirmed `email_subscription` rows for
their verified address; no rows move. Signing in again with the same address is
the same account.

Admins keep email and password, and gain a second factor (Better Auth's
`twoFactor`, TOTP) before anyone else is made an admin. Contributors may add
one.

## What contributors can propose

Each kind is small, has a clear "before" and "after", and has a page it belongs
on, where the control appears.

1. **Correct a meeting's details** (meeting page): title, date and time, time
   zone, status (scheduled, held, cancelled, rescheduled), location, and which
   public body held it ("Held by").
2. **Add or fix a record link** (meeting page): an agenda, agenda packet,
   minutes or recording that the import missed or linked wrong. Only a link: on
   approval the host fetches it with the polite fetch (ADR 0010) like any
   imported record, and video is linked, never stored. The proposal must give a
   link on a government or platform host; anything else is flagged to the
   reviewer.
3. **Suggest a news article** (meeting, public body and person pages): the press
   item fields from #33, linked to that page's record.
4. **Suggest a public body, or a place** (Place pages, and a "Suggest a place"
   page): a name and an address for its meetings page. An admin finishes it in
   the existing Add a government flow; nothing is fetched until then.
5. **Suggest a recording channel** for a public body.

Readers can **report a problem** on any meeting or public body page: a short
note, no field changes. Reports land in the same queue.

Not open to contributors, now or by later default: plugin code and plugin
versions (the code runs with the gateway's identity; ADR 0011), source settings
and title rules, imports and backfills, deleting anything, people's roles, and
anything about people beyond correcting a name's spelling (which waits until
person pages need it). These stay under `/admin`.

Admins see the same in-page controls, but labelled **Edit** instead of **Suggest
a change**, and their change applies at once. It still goes through the same
code as an approved proposal, so it is recorded the same way.

## The approval queue

One table, `proposal`:

- `kind` (one of the five above, or `report`), `target_id` (any TypeID),
  `changes` (JSON: field to new value), `base` (JSON: the same fields' values
  when the proposal was made), `reason` (required, plain text) and
  `evidence_url` (required for kinds 1 and 2: where the right value can be seen,
  such as the government's own page).
- `status`: `pending`, `approved`, `rejected`, `withdrawn` or `stale`. A
  proposal goes `stale` when an import changes one of its fields before review,
  since `base` no longer matches; the reviewer sees both values.
- `proposed_by`, `created_at`, `reviewed_by`, `reviewed_at`, `review_note`.

Admins review at `/review`, linked from the header with a count while anything
is pending: a list oldest first, filterable by kind and place, each showing the
page's current value, the proposed value, the reason and the evidence link, with
Approve, Reject (note required) and Approve with edits. The importer's own
conflicts (`field_provenance.pending_value`, a locked field the source now says
differently) appear in the same list, so there is one place to look.

Approving writes the change and a `field_provenance` row with `set_by = 'user'`,
the proposer as `setter_id`, and `locked = 1`, so the next import keeps it and
records any disagreement (ADR 0006). An admin's direct edit does the same with
`set_by = 'moderator'`. Contributors are emailed when their proposal is decided
(counted against the email budget; they can turn it off).

## Audit trail

Every change made by a person, and every decision, is an append-only
`audit_event` row: who, what action, which record, the before and after values,
the proposal it came from, and when. Role changes and suspensions are audit
events too. Nothing updates or deletes these rows; an undo is a new event.

Publicly, a corrected field shows a small "Corrected" mark that opens its
history: the old value, the new value, the reason, the evidence link, and the
date. It says "a contributor" or "an admin", not who; admins see names. This
keeps the record honest about what came from the government and what came from
us, without making volunteers public.

## Abuse and limits

- **Who can contribute is chosen.** Contributor is granted by an admin, from a
  reader's request (which asks why, and optionally where they're from) or by
  invitation. There is no self-serve contributor sign-up.
- **Rate limits** live in D1 (`auth_rate_limit` for Better Auth's own routes, a
  counter table for ours): email links, 3 per address and 10 per IP per hour;
  reports, 10 per reader per day; proposals, 50 per contributor per day and at
  most 25 pending at once. Admins can change these in `app_meta`.
- **Bots**: Cloudflare Turnstile on the sign-in, subscribe and report forms
  (free, no tracking cookies). The forms still work without JavaScript by
  falling back to the rate limits alone.
- **Content**: proposals are plain text and URLs, never HTML or Markdown; URLs
  must be `https`, and are shown as text until approved. Changes are checked
  with the same validation the importer uses.
- **Cleanup**: suspending someone rejects their pending proposals in one step
  and leaves their approved changes (which an admin can undo one by one from the
  audit trail).
- **Email budget**: sign-in links and decision emails count against the 3,000 a
  month Cloudflare Email Service limit, shown on the admin home beside alerts.
  If sign-ins crowd out alerts, alerts win: sign-in links are refused past 80%
  of the budget with a message to try later.

## Where things live

- In-page controls: meeting, public body, Place and person pages, built from
  shared components (`SuggestChange`, `ReportProblem`, `CorrectedMark`) added to
  `/design-system` and checked by axe.
- `/account`: a reader's alerts, their proposals (contributors) and a sign-out.
- `/review`: the queue (admins). `/admin/people`: roles and suspensions.
- `/admin` keeps the tools that aren't about one page: sources, plugins, Add a
  government, recordings backfill, link health, email budget.
- Server: `server/api/proposals/` (contributors; `can()` per route),
  `server/api/review/` (admins), with query helpers in `packages/db`.

## Build order

1. Roles, `can()`, email-link sign-in, `/account` with alerts, role management.
2. Proposals and the queue for meeting corrections and press, the audit trail,
   the "Corrected" mark, rate limits and Turnstile.
3. Record links, places, recording channels; reports.

## Wording

Role names and button labels are public words. They follow the site's
terminology review (Hunter, 2026-12-13): "Places" (not jurisdictions), "records"
(agendas, minutes, recordings, transcripts), the body's own name wherever there
is one, slots phrased by what they do ("Held by", "Who meets here"), and "public
body" only where a noun can't be avoided. New words here: "reader",
"contributor", "Suggest a change", "Edit", "Report a problem" and "Corrected",
whose history always says who (by role) corrected the field and when. The
internal glossary keeps its terms (`body`, `artifact`). Add `proposal`,
`reader`, `contributor` to GLOSSARY.md when this is built.

## Considered Options

- **Subscribing creates an account**: one fewer concept, but every subscriber
  becomes a stored person, and #32 promised alerts without an account. With
  email-link sign-in, a subscriber is one click from being a reader anyway.
- **Passwords for readers**: more to secure and support for people who only want
  alerts.
- **Open contribution (any reader can propose)**: more help, but the review load
  and spam would fall on one admin with an hour a week. Granting it by hand can
  be relaxed later, for example after a reader's reports prove useful.
- **Contributors' changes go live, admins review after**: faster, but a wrong
  meeting time on a public-records site misleads people who show up.
- **Better Auth's `admin` plugin** for roles and bans: still adds impersonation
  we don't want (ADR 0007), and a single role column with `can()` is enough.
- **Contributors may edit plugin code with review**: the review would have to
  catch malicious code reliably, and a sandbox still speaks with the project's
  identity to government sites. Admin only.
- **Separate admin edit pages instead of in-page controls**: what we have now;
  it hides who can fix what, which is what Hunter asked to change.
