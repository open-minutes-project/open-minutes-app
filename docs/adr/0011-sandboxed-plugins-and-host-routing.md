# Plugins run in sandboxes; bodies, titles and recordings are host settings

The app has to serve governments anywhere in the US with as little custom code
per government as possible (Hunter, 2026-12-13;
[us-wide-standardization.md](../research/us-wide-standardization.md)). Two
things stood in the way: every new site needed a commit, and the plugins we had
carried one government's quirks in their settings (BoardBook's `bodyRules` and
`youtube`).

## Plugins run as Cloudflare Dynamic Workers

Every plugin, bundled or written in the admin, runs in its own Dynamic Worker
(Worker Loader binding `LOADER` on the ingest Worker, open beta, Workers Paid).

- `pnpm build:plugins` bundles the SDK and each `plugins/source-*` into
  `workers/ingest/generated/bundles.js` (gitignored; `pnpm build` runs it).
- Admins can write plugin code at `/admin/plugins`. Each save is an immutable
  `plugin_version` row; a test run lists meetings and reads the first in a
  sandbox, storing only the outcome; activating a version makes imports run it
  instead of the repository's bundle. Deactivating goes back to the bundle.
- A sandbox has no network of its own: `globalOutbound` is the ingest Worker's
  `PoliteGateway`, which applies the polite fetch (ADR 0010) to every request.
  It gets no bindings; its cache is an RPC stub the host owns.
- The web app reaches sandboxes through the ingest Worker's `PluginService`
  entrypoint over the `INGEST` service binding (describe, check settings, test
  run, `detect`, `listBodies`). Nothing there writes to the database.
- `PLUGIN_SANDBOX: "off"` runs bundled plugins in-process, as before.

Rejected: plugin code from the database run with `eval` or `new Function` (not
allowed on Workers, and no isolation); a separate plugins Worker per vendor
(still a deploy per change).

## Body routing, title rules and recordings belong to the host

- Plugins may say which bodies a listed meeting convened. The host skips
  listings none of whose bodies the source maps, without reading them, so a
  plugin can list every body and the source's mappings choose.
- `source.title_rules` route a meeting whose title contains some text to a body,
  or skip it, whatever the plugin said. First match wins.
- `recording_channel` rows say where a body posts recordings its platform
  doesn't link: a YouTube channel or playlist. After each import round the
  ingest Worker matches the channel's newest uploads to the body's recent
  meetings by the date in the title or the upload time, links each match as a
  `video` artifact (never stored) and marks the meeting held. A later import
  that finds no minutes doesn't undo `held`.
- Plugins gain optional `detect(url)` (settings from a page address, no
  fetching) and `listBodies(ctx)` (the platform's own list), which the "Add a
  government" flow uses.

## Adding a government is data

`/admin/governments/new` mints the place's OCD division ID from the state, kind
and name (editable), takes the state's main time zone, detects the platform from
a pasted address, lists its bodies, and adds the jurisdiction, bodies, source
and mappings in one batch. The governing body gets a **presumed** legal basis
citing the state's act from `@pma/legal` (`verified_at` empty until someone
checks). _ADR 0024 removed the legal basis._
