# Public meeting records are fetched even where robots.txt disallows them

Every request the app makes goes through the polite fetch
(`packages/source-sdk`): it identifies itself with a User-Agent, spaces requests
per host (at least 1 second, or the site's `Crawl-delay`), retries gently, and
reads robots.txt. Until now a robots.txt `Disallow` also refused the request.

Some publishers' robots.txt rules block records the public has a right to. Zoom
disallows `/rec/*` on every account's subdomain, so Happy Valley's recordings of
its own council meetings, which Zoom deletes after about a year, couldn't be
checked (#31) or archived (#45) at all.

Hunter set the project's rule (2026-12-13): scrape public content respectfully,
but open meeting laws make meeting records public, so the app may retrieve them
even when robots.txt says otherwise.

So the ingest Worker runs the polite fetch in **`robots: "public-records"`**
mode. A disallowed request is still sent, and it still carries the User-Agent,
waits its turn and honours `Crawl-delay`. Each one is reported to
`onRobotsOverride`, which the Worker logs once per origin per isolate, so
overrides stay visible. Everything the Worker fetches is a meeting record or the
listing that leads to one: plugins read meetings, the import downloads their
documents and recordings, and link checks request the artifacts' own URLs.
Nothing crawls beyond what a meeting links to.

Respectful still means: no faster than the polite fetch allows, no login or
paywall circumvention, no passcodes guessed, and only the records themselves.
Code that fetches anything that isn't a public meeting record (for example a
general crawl of a site, or press coverage) uses the default **`"obey"`** mode.

## Amendment: a plainer User-Agent (2026-12-28)

The User-Agent was `OpenMinutesBot/1.0` with a contact URL. Legistar answered
403 to every Metro import (#203), so it's now
`OpenMinutes/1.0 (open-minutes-project)`:

- **No web address**, because some vendors' firewalls appear to refuse any
  User-Agent that contains one. Removing it wasn't enough on its own.
- **No "Bot"**, because Legistar refused the same request under the old name and
  accepted it under this one. Its filter may be meant to stop bots. Hunter chose
  to rename the importer anyway.

It still names the project, so a site owner can look us up or block us, but
there's no link to follow. Never pose as a browser or another crawler to get
past a refusal.

## Considered Options

- **Always obey robots.txt**: the conventional choice, but it loses records the
  law makes public, and Zoom's rule isn't aimed at public bodies' own
  recordings.
- **Per-source switch**: finer grained, but every source the app has is
  public-record content, so the switch would always be on; the mode is set where
  the fetch is created instead, and plugins don't choose.
- **Ignore robots.txt entirely**: the file also carries `Crawl-delay`, which the
  app keeps honouring.
