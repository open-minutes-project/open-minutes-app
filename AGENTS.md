# Agent guide

Read [PLAN.md](PLAN.md) for what the app is and why, [GLOSSARY.md](GLOSSARY.md)
for the domain terms, and the ADRs in [docs/adr](docs/adr) for decisions already
made. The GitHub issues are the work queue.
[docs/development.md](docs/development.md) covers setup and commands.

## Agent skills

Find project skills in [.agents/skills](.agents/skills). To use a skill by name,
read `.agents/skills/<name>/SKILL.md` and follow its instructions. Resolve
linked resources relative to that file. Use skills marked “Only on explicit
request” only when the user asks for them. If delegation is unavailable, work
through the same steps sequentially and keep each task's findings separate.

When refreshing skills from the sources in `skills-lock.json`, preserve local
instructions and check for tool-specific files before committing.

## Done means green

Before pushing, run what CI runs: `pnpm check`, `pnpm typecheck`, `pnpm test`,
then `pnpm build && pnpm test:e2e`. CI (`.github/workflows/ci.yml`) runs the
same on every push, with the e2e specs split over three runners
(`playwright.config.ts`; if one shard grows much slower, move a file).

## Layout

- `apps/web`: Nuxt app, deployed as one Worker (Nitro `cloudflare_module`).
  Server code reaches D1 through `useDb(event)` (`server/utils/db.ts`), never
  through the raw binding. Bindings are typed in `server/env.d.ts`; add one
  there and in `workers/web/cloudflare.config.ts` together.
- `workers/web`: how `cf`, the Cloudflare CLI, serves, bundles and deploys the
  web app; no code of its own. Local data lives there, in `.cloudflare/state`.
  Each Worker is described by its `cloudflare.config.ts`, and
  `workers/deploy-settings.ts` holds what a deploy fills in. Use Wrangler only
  for what `cf` can't do (docs/development.md), through
  `scripts/lib/wrangler.ts`. A new kind of binding in the web app needs a line
  there, so `nuxt dev` gets it too.
- UI: build pages from the shared components in `apps/web/app/components` (shown
  together at `/design-system`) and the tokens in `app/assets/css/main.css`. Use
  color tokens, never hex values, so dark mode (which follows the device
  setting) works; text on the yellow highlight uses `--color-on-highlight`, and
  text on its pale tint `--color-on-highlight-tint`. Add each new page to
  `e2e/accessibility.spec.ts` so axe checks it against WCAG 2.2 AA in light and
  dark mode.
- Open Graph: every design change includes a review of the link previews, in the
  same PR. A design change is any change to the site's colors, type, mark, name,
  descriptions, page titles or page layouts. Look at
  `apps/web/public/og-image.png` beside the changed pages, and compare their
  `og:` tags with what the pages now say. `pnpm icons` draws the image and icons
  from the tokens in `main.css`, the mark in `SiteHeader.vue` and the town in
  `CivicIllustration.vue`; rerun it after changing any of them. The image's
  type, layout and words are set in `scripts/icons.ts`, so match those by hand.
  Say in the PR what you compared, and what you changed or why nothing needed
  to.
- Rendering: every page is server-rendered on the Worker; nothing is prerendered
  and Nuxt's `swr`/`isr` rules aren't used, since pages depend on the visitor's
  locale, theme and sign-in. Anonymous visitors' public pages and read APIs are
  served from Cloudflare's edge cache, stale-while-revalidate
  (`server/utils/edge-cache.ts`, keyed by URL, picked locale and theme). A
  public page or API listed in `edgeCacheKind` must read nothing else from the
  request; anything per-visitor stays off that list. The home page's meetings
  near the visitor (`NearYou.vue`) are fetched by the browser from the uncached
  `/api/nearby`, which reads the `place` cookie or `request.cf`; no page reads
  either. In-app navigation uses View Transitions (styles at the end of
  `main.css`).
- SEO: public pages set a `description` with `useSeoMeta` and, for records,
  schema.org data with `useStructuredData()`; `app.vue` sets canonical and Open
  Graph defaults. Record pages are listed in the sitemaps
  (`server/routes/sitemap.xml.ts`, `sitemaps/[name].ts`); private and form pages
  get `noindex` in `nuxt.config.ts` `routeRules` and `robots.txt.ts`.
- `packages/db`: Kysely schema types, queries, and the SQL migrations shared by
  every Worker. Query helpers live here so they're unit-testable.
- `packages/auth`: Better Auth config shared by the web app and its tests.
  Admin-only server routes go under `server/api/admin/`, which
  `server/middleware/admin.ts` guards; admin pages go under `app/pages/admin/`.
  Better Auth's tables are ordinary migrations (ADR 0007). Roles (ADR 0012):
  public, reader, contributor, admin; what each may do is `can()` in
  `packages/auth/src/roles.ts`. Readers may suggest speakers' names and report
  wrong links (ADR 0028), guarded by `requireSuggest`, which also honors the
  switch on `/review`. Pages show controls from `useViewer()`; every write
  checks `requireCan(event, action)` on the server. Contributors' changes are
  `proposal` rows an admin approves at `/review`; every change by a person is an
  append-only `audit_event`, and a changed meeting field is locked in
  `field_provenance` so imports keep it.
- Admin sign-in (ADR 0024): guard an admin route with `requireAdmin`, or with
  `requireFreshAdmin` when it hands out access or runs new code
  (`apps/web/server/utils/auth.ts`). Never trust `isAdmin` alone there.
- Accounts without an email address (ADR 0026): `packages/auth/src/passkeys.ts`
  and `recovery-plugin.ts`, opened by `ACCOUNT_SIGN_UPS` in
  `workers/web/cloudflare.config.ts`. Such an account stores a placeholder
  address, so read an address only through `contactEmail()` before showing it or
  sending to it, and expect null. Anything that changes how someone signs in
  goes through `requireRecentSignIn` or `guardPasskeys`.
- Favorites: `packages/db/src/favorites.ts` and `favorite-list.ts`. Only their
  owner may see them, so never show or count them on admin pages, in MCP tools,
  the public API, downloads or logs, and never add them to a cached route. Pages
  read them through `useFavorites`, which marks the page `private, no-store`.
  Post a body's ID in a form, never in an address.
- Browser notifications: devices are in `packages/db/src/push-devices.ts`, who
  hears what and when in `push-news.ts`, and the ingest Worker queues them every
  hour (`push-schedule.ts`) and sends them (`push-send.ts`). A device's endpoint
  is a secret that reaches one person's browser: never log it, or an error that
  could quote it, and never call it from the web Worker, whose traces record
  addresses. `apps/web/public/notifications.js` is the site's only service
  worker; it must never handle `fetch`. Whatever ends someone's access also
  turns their devices off (`buildRemovePushDevices`). `scripts/deploy.ts` makes
  the signing key, `PUSH_SIGNING_KEY`, once; a new one turns off every device.
- What's new (`/favorites/new`): `packages/db/src/favorite-news.ts`. What counts
  as news is `news-rule.ts`; use it wherever the site says something is new. The
  last visit stays in the browser's local storage (`useLastVisit`), so never
  send it to the server or store when someone reads.
- Exporting and deleting accounts (ADR 0027): a table that stores something per
  person needs an entry in `ACCOUNT_DATA` (`packages/db/src/account-data.ts`),
  which says what deleting an account does to it and how the export reads it. A
  unit test fails without one. Mention what's stored on `/privacy` and, if
  deleting removes it, on `/account/delete`.
- Saved meetings and moments: `packages/db/src/saved.ts` and `saved-list.ts`.
  Only their owner may see them, so never show or count them on admin pages, in
  MCP tools, the public API, downloads or logs, and never add them to a cached
  route. A meeting's page reads them through `useSaved`, apart from the meeting,
  and marks itself `private, no-store`. Store only the meeting, transcript and
  time: `apps/web/server/utils/saved-moments.ts` reads the words when the page
  is made, so corrections and removed names apply. They have no foreign key to
  the meeting, so expect one that's gone.
- Saved searches: `packages/db/src/saved-searches.ts`. Only their owner may see
  them, so never show or count them on admin pages, in MCP tools, the public
  API, downloads or logs, and never add them to a cached route. `/search` reads
  its address with `readSearchQuery`; a new filter there needs a choice about
  whether saving keeps it.
- Admin MCP server (ADR 0019, 0025): `apps/web/server/routes/mcp.ts`, with its
  tools in `apps/web/server/mcp/`. A tool calls an existing API route through
  `useAdminApi` and holds no rules of its own; add the route first. Sign-in is
  `packages/auth/src/mcp.ts`, apart from `createAuth`. Give each new tool a rule
  in `policy.ts`; without one it is denied.
- Corrected links (ADR 0028): `packages/db/src/link-corrections.ts` replaces a
  record's link and locks `source_url` in `field_provenance`; imports keep it
  (`keepCorrectedLink` in `workers/ingest/src/upsert-artifacts.ts`). Never fetch
  a suggested address before an admin approves it.
- Speaker names (ADR 0021): `transcript_speaker` holds who a transcript
  version's numbered speakers are, as corrected or confirmed at
  `/speakers/suggest`. Other names are worked out when the page is made
  (`packages/db/src/speaker-suggest.ts`) and never stored, choosing only among
  officials the body's agendas and minutes name with a title
  (`document_official`, read by the ingest Worker's `src/officials.ts`) and
  people named by someone before. There are no member lists (ADR 0022). Never
  feed a worked-out name back in as a source. Name only officials and staff: a
  public commenter's name must never be stored or suggested.
- `packages/feeds`: iCalendar and RSS builders for each body's feeds, served
  from `apps/web/server/routes/bodies/[id]/`. Pure functions, so unit-tested.
- `packages/email`: the `EmailSender` interface (Cloudflare Email Service
  `send_email` binding behind it), `sendAndLog` (logs every send to `email_send`
  for the budget, never throws), and email templates. Tests use
  `memorySender()`. Subscriptions: sign-up, confirm and unsubscribe are plain
  form posts to `apps/web/server/routes/subscriptions/` (pages in
  `app/pages/subscriptions/`). Sign-ups are closed for now: `emailSignUpsOpen`
  in `apps/web/shared/utils/email-sign-ups.ts` opens them again. The ingest
  Worker's `src/notices.ts` emails confirmed subscribers after each run, using
  the `notices_through` watermark in `app_meta`.
- `plugins/`: the source plugin SDK (`plugins/source-sdk`) and every plugin
  (`plugins/source-*`) live in the public
  [plugins repository](https://github.com/open-minutes-project/plugins), which
  `pnpm plugins` checks out here at the commit pinned in `plugins.json` (run it
  before `pnpm install`; the folder is gitignored, and is its own git
  repository). Change plugins or the SDK with a PR there, with its own CI and
  lint rules, then `pnpm plugins:update` and a PR here to bump the pin (ADR
  0014). The app imports them as before (`@pma/source-sdk`, `@pma/source-*`).
  Plugins run on Workers: web-standard APIs and `nodejs_compat` only. How to
  write and test one: `plugins/source-sdk/README.md`; copy
  `plugins/source-example`. Fetch only through the host's polite fetch: public
  meeting records may be retrieved where robots.txt disallows them, but always
  identified, rate-limited and logged, and nothing beyond the records (ADR
  0010).
- `packages/plugins`: the plugin registry (`src/registry.ts`; register new
  plugins there), shared by the ingest Worker and the admin sources pages, which
  check settings against each plugin's `configSchema`. Every plugin runs in a
  Dynamic Worker sandbox (ADR 0011): `pnpm build:plugins` bundles them for the
  ingest Worker (`workers/ingest/src/sandbox*.ts`, `plugin-service.ts`); admins
  can also write plugin code at `/admin/plugins` (`plugin_version`).
- `packages/legal`: each state's name, codes, OCD division IDs and time zones.
  No law citations (ADR 0024). Nothing in core may assume one state.
- Body choices are host settings, not plugin settings: `source_body` mappings,
  `source.title_rules`, and per-body `recording_channel` rows
  (`workers/ingest/src/recordings.ts`). Plugins implement `detect` and
  `listBodies` so `/admin/jurisdictions/new` can set up a place without code.
- `workers/ingest`: import Worker. A cron queues one import per enabled
  `source`; the queue consumer runs it (`src/run.ts`): raw payloads go to R2,
  plugin output is validated, and each meeting is written in one D1 batch.
  Routine runs list only the lookback and lookahead window; older history is a
  backfill (`source_backfill`, `src/backfill-jobs.ts`): chunks of dates, newest
  first, one import run each, saving its place after every chunk. Once a week
  per source, `queueDueRechecks` starts a backfill of its last six months, for
  late minutes and replaced files (`packages/db/src/backfill-rechecks.ts`). No
  copies of documents or media are kept (ADR 0013): documents are downloaded
  only to hash them (`src/documents.ts`, `src/upsert-versions.ts`), transcripts
  are parsed into `transcript` rows, and pages link the publisher's file plus
  the Wayback Machine's copy (`src/wayback.ts` looks snapshots up and asks for
  saves). After each queued run, `src/alerts.ts` opens, retries or resolves the
  source's failure alert and emails the admins. The same cron queues the
  transcript work (`src/transcripts-run.ts`): the NCSD recordings backfill from
  DistrictView (`src/districtview.ts`; its video list is committed in `data/`,
  with `ncsd-channel-2026.json` for the streams between DistrictView's end and
  the channel feed's reach, unmatched videos listed at `/admin/backfill`), a
  caption lookup (`src/captions.ts`) that imports Internet Archive captions as
  transcripts, then transcription jobs for recordings without any, with the
  engine an admin picks at `/admin/transcription` (`src/whisper-schedule.ts`):
  Workers AI Whisper within the minutes budget in `cloudflare.config.ts`, or
  Cohere's API (`COHERE_API_KEY` secret), one Workflow step per audio chunk
  (`src/engines.ts`, `src/transcribe-workflow.ts`); or queued for a
  transcription worker, a computer such as an admin's Mac running
  `tools/transcribe-worker`, which claims jobs from
  `apps/web/server/api/transcription-worker/` with a token and posts the text
  back. Every machine transcript records its model (`transcript.model`). Admins
  redo unlabeled ones with speaker labels through
  `packages/db/src/speaker-label-redo.ts`. Sources (plugin, settings, date
  limits) and their body mappings are rows in `source` and `source_body`, added
  by migration like other seed data; `src/sources.test.ts` checks each against
  its plugin's settings schema. Tests use `src/test-harness.ts` (in-memory D1
  and R2, example plugin fixtures).
- Vendor tunnel (ADR 0023): `workers/ingest/src/vendor-tunnel.ts` sends only
  Metro's Legistar URLs through a Cloudflare Tunnel on an admin's computer. Add
  a host only after checking its vendor's terms, never for CivicPlus products.
- `scripts/deploy.ts`: CI deploy; see its header comment. It ships only the
  build that `scripts/release.ts` can verify, and only its step gets the
  Cloudflare token. Pin actions in workflows to a full commit ID.

## Migrations

- Create a migration with `pnpm db:migration <snake_case_name>`, which names it
  for the current UTC time (`YYYYMMDDHHMMSS_name.sql`), so parallel PRs never
  collide. Update `packages/db/src/schema.ts` in the same commit. `cf` applies
  unapplied migrations in order of that leading number and tracks them by file
  name; the original `0001`–`0017` files keep their names.
- Migrations are append-only: once merged, fix forward with a new file. If yours
  depends on one that merged after you created it, recreate yours so its
  timestamp is later.
- Unit tests apply every migration to an in-memory D1 (see
  `packages/db/src/index.test.ts`), so a broken migration fails `pnpm test`.

## Conventions

- TypeScript everywhere, run directly by Node 26 (type stripping): use only
  erasable syntax (no `enum`, no parameter properties) in scripts.
- Imports between workspace packages use `workspace:*` and point at `src/` (no
  build step for internal packages).
- oxlint runs with the pedantic category: exported and top-level functions need
  a JSDoc with `@param` and `@returns` (types come from TypeScript).
- Dates and times shown to people follow the visitor's locale: format them with
  the helpers in `apps/web/app/utils/dates.ts`, passing `useLocale()` (picked on
  the server from Accept-Language and reused by the browser, so hydration
  matches). Never hard-code a locale or a month name. Meeting times stay in the
  meeting's own time zone.
- Add new real words to `project-words.txt` (kept sorted) when cspell flags
  them.
- New dependencies that run install scripts must be approved in
  `pnpm-workspace.yaml` under `allowBuilds`.
- Cloudflare resources (D1, R2, queues) are created by CI with the repo's
  Cloudflare token, never by hand; extend `scripts/deploy.ts` when adding one.
