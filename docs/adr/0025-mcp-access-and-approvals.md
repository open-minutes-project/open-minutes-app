# 0025. Connected apps read by default, and changes wait for an approval

## Context

ADR 0019 gave every connected app all of an admin's tools. Apps also read text
written by the public and by other websites, which can hold instructions. The
only guard was asking the app to check first (#275).

## Decision

- **One table of rules.** `apps/web/server/mcp/policy.ts` gives each tool the
  access it needs and, if it changes something, what it affects. A tool that
  isn't in the table is never offered or run, and a test compares the table with
  the tools. The rules are checked where a tool is called, not only in the list
  an app sees.
- **Nine kinds of access**, each an OAuth scope: `research`, `operations`,
  `diagnostics`, `review`, `vendors`, `publish`, `sources`, `jobs` and
  `destructive`. Only `research` is given unless the admin ticks more. An app
  gains access only by asking the admin again; narrowing or removing it works on
  the next request.
- **Research reads as a visitor.** Those tools call the public API without any
  sign-in, so they can only return what the site publishes. Other results leave
  out names and email addresses, and leave out settings and raw errors unless
  the app has `diagnostics`.
- **Look-ups can't write.** They get an API that refuses anything but GET, apart
  from two listed routes that contact a meeting website and save nothing.
- **A change is a plan first.** Calling a tool that changes something saves a
  plan and returns a link. `/admin/approvals` shows the records it affects, old
  and new values, whether visitors see them, the work it starts, what can't be
  undone and what limits its cost. `plan_changes` asks for up to 10 steps
  together.
- **An approval is for that plan only.** It's bound to a digest of the exact
  steps and of each record's current state. It lasts 15 minutes, works once, and
  only a person signed in on the site can give it.
- **Everything is checked again when it runs**: the app, its access, the admin
  who approved, the steps and the records. If a record changed, nothing runs.
  Steps run in order and stop at the first failure. Running a finished plan
  again returns its first outcome.
- **The audit trail says an app did it**: the app, who asked, who approved, the
  tools, the records and the outcome. It leaves out the words, which stay on the
  plan. None of it appears in public history.

## Consequences

- Every app connected before this has to be connected again.
- An app acting on a planted instruction can at most read what the admin allowed
  and put a plan in front of them. Reading the plan before approving it is what
  protects the site.
- A record can still change in the moment between the last check and the write.
  The API's own checks for stale edits cover sources; elsewhere the last write
  wins, as it does between two admins.
- A plan interrupted while running stays marked as started and is never retried
  by itself.
