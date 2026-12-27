# Open Minutes Project

Public meeting records, organized, searchable, and in one place, at
<https://openminutesproject.org>. See [PLAN.md](PLAN.md) for goals and design,
[GLOSSARY.md](GLOSSARY.md) for terms, [docs/adr](docs/adr) for decisions, and
[docs/research/initial-bodies.md](docs/research/initial-bodies.md) for the first
bodies covered.

Stack: Nuxt on Cloudflare Workers, D1 (SQLite) through Kysely, a PNPM monorepo
with tools pinned by mise.

## Layout

| Path               | What                                          |
| ------------------ | --------------------------------------------- |
| `apps/web`         | Nuxt app (public site and admin)              |
| `workers/ingest`   | Import Worker for scheduled source runs       |
| `packages/db`      | Schema types, queries, and D1 migrations      |
| `packages/auth`    | Admin sign-in (Better Auth)                   |
| `packages/email`   | Email sending, logging, and templates         |
| `packages/feeds`   | iCalendar and RSS feed builders               |
| `packages/legal`   | Open meetings acts, citations, time zones     |
| `packages/plugins` | Plugin registry                               |
| `plugins/`         | SDK and source plugins, from [their repo][pr] |
| `e2e/`             | Playwright tests against the production build |

## Local setup

1. Install [mise](https://mise.jdx.dev/), then run `mise install` in the repo to
   get the pinned Node, pnpm, shellcheck, and shfmt.
2. `pnpm plugins` to check out the [plugins repository][pr] (the plugin SDK and
   every source plugin) into `plugins/` at the commit pinned in `plugins.json`,
   then `pnpm install`
3. `pnpm --filter @pma/web migrate:local` to create the local D1 database
   (stored under `apps/web/.wrangler/`). Then run `pnpm directory:load` to load
   the national directory into local D1.
4. `cp apps/web/.dev.vars.example apps/web/.dev.vars` for the local auth secret.
5. `pnpm admin:create --email you@example.org --name "Your Name"` to make a
   local admin (it asks for a password).
6. `pnpm dev`, then open <http://localhost:3000>. Admin pages are under
   `/admin`.

`nuxt dev` emulates the Cloudflare bindings in `apps/web/wrangler.jsonc`
locally, so the dev server reads the same local D1 as `wrangler dev`.

## Commands

| Command                          | What                                               |
| -------------------------------- | -------------------------------------------------- |
| `pnpm check`                     | Lint (oxlint, shellcheck), format check, spelling  |
| `pnpm fix`                       | Auto-fix lint and formatting                       |
| `pnpm typecheck`                 | TypeScript in every package                        |
| `pnpm test`                      | Unit tests (Vitest)                                |
| `pnpm build`                     | Bundle plugins, then build the web app             |
| `pnpm build:plugins`             | Bundle plugins for the ingest Worker's sandboxes   |
| `pnpm plugins`                   | Check out the plugins repo at the pinned commit    |
| `pnpm plugins:update`            | Pin the plugins repo's latest `main`, check it out |
| `pnpm test:e2e`                  | Serve the build in workerd and run Playwright      |
| `pnpm --filter @pma/web preview` | Serve the production build at port 3000            |

`pnpm test:e2e` needs `pnpm build` first and a Playwright browser
(`pnpm exec playwright install chromium`). Run `pnpm build:plugins` before
`wrangler dev` in `workers/ingest`: the ingest Worker imports the generated
plugin bundles (ADR 0011).

## Migrations

Migrations are plain SQL files in `packages/db/migrations`, applied with
[wrangler's D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/).
Each Worker's `wrangler.jsonc` points its `migrations_dir` there.

- New migration: `pnpm db:migration <snake_case_name>` creates
  `YYYYMMDDHHMMSS_name.sql` (UTC), so parallel branches never pick the same
  name. Write the SQL, then update the Kysely types in
  `packages/db/src/schema.ts`. Don't use `wrangler d1 migrations create`: it
  numbers files `NNNN_`, which collide between branches.
- Apply locally: `pnpm --filter @pma/web migrate:local`
- Apply to production: done by the deploy (below). To run it by hand, use
  `pnpm deploy:web`, which resolves the database ID first.

## National directory

Search at `/find`. For the same public data as JSON, use
`GET /api/directory?q=Kansas+City&state=mo&kind=city&page=1`. The query, state
(two-letter code), type and one-based page are optional. Results include the
release year, total, page size (25), page and rows. Each row has a Census ID or
local jurisdiction ID, a path for a linked place and a numeric tracking flag (1
when an enabled source maps to a body). This endpoint serves the finder. Its
response contains no request history.

The pinned [2026 Census Bureau Government Units Listing][census] covers all 50
states and DC. The four government sheets contribute 93,052 records, including
419 dormant units. Pension systems and mailing addresses are excluded. There is
no nationwide list of individual boards here. See
[ADR 0018](docs/adr/0018-national-discovery.md) for linking, requests and opt-in
rules.

### Annual refresh

1. Download the [Census archive][census]. For 2026 the original ZIP has SHA-256
   `175d1346edcf374a9cf28b7d5d61b5b65395732bdaa6488e0bad0f106e368b1d`.
2. From the repository root, replace the path and year in
   `uv run --with openpyxl==3.1.5 python tools/directory/prepare.py gov_units_2026.zip 2026`.
   A local XLSX works too. This overwrites only the compressed reference data
   after validating sheet headers, state coverage and unique IDs.
3. Compare counts, new and missing units and the reviewed links in
   `scripts/lib/directory.ts` with the published release. Adjust the expected
   totals in its test after review. Run `pnpm directory:load` locally after
   migrations, then `pnpm test` and the browser suite. Commit the snapshot.
   Neither CI nor production needs to fetch the archive.
4. The deploy checks the snapshot digest after D1 migrations. A changed file
   triggers one transactional D1 file import, which can briefly pause database
   access. An unchanged snapshot is skipped. Actions records the totals and
   compares source IDs and schedule flags before and after the load. To revert a
   data release, restore the previous snapshot in Git and redeploy. Local edits
   and links survive a refresh.

[census]:
  https://www2.census.gov/programs-surveys/gus/datasets/2026/gov_units_2026.zip

## Admin sign-in

The owner signs in at `/admin/sign-in`. Admin accounts are made with
`pnpm admin:create`, which hashes the password and writes the account straight
into D1. Add `--remote` to create the production admin. It needs wrangler
pointed at the account CI deploys to: export `CLOUDFLARE_ACCOUNT_ID` (the repo
variable's value), then either `wrangler login` or export
`CLOUDFLARE_API_TOKEN`. Without the account ID, wrangler may search another
account you belong to and report that the database doesn't exist. Running it
again for the same email resets the password and signs out every session. How
Better Auth's tables fit with the migrations is in
[ADR 0007](docs/adr/0007-auth-schema-in-app-migrations.md).

## Deploy

Pushes to `main` deploy from GitHub Actions. The deploy job needs:

- Secret `CLOUDFLARE_API_TOKEN` (Workers Scripts, D1, Workers R2 Storage,
  Queues: Edit; Account Settings: Read; and, for the `openminutesproject.org`
  zone, Workers Routes: Edit)
- Variable `CLOUDFLARE_ACCOUNT_ID`

Without `CLOUDFLARE_ACCOUNT_ID` (in a fork, say), the deploy job is skipped.
When it runs, `scripts/deploy.ts` finds the `public-meetings` D1 database
(creating it on the first deploy), applies pending migrations to it, creates the
ingest Worker's R2 bucket and queue if they're missing, and deploys both
Workers. On an existing deployment the web app goes first, so its API already
understands every job the updated ingest Worker can queue. On the first deploy
the ingest Worker goes first so the web app's service binding resolves. The
first deploy also generates the Worker secret `BETTER_AUTH_SECRET`, which signs
session cookies; nobody needs to set or see it. The site is served at
<https://openminutesproject.org> (a Workers Custom Domain declared in
`apps/web/wrangler.jsonc`; plain HTTP and `www.` redirect there, and responses
send HSTS), and still at `public-meetings.<account-subdomain>.workers.dev`.
Pages and feeds name `openminutesproject.org` as canonical (`siteUrl` in
`apps/web/nuxt.config.ts`).

Imports run from the ingest Worker on the cron in
`workers/ingest/wrangler.jsonc` for each enabled source. An admin can start one
for a single source with `POST /api/admin/sources/{id}/import`.

To deploy from a laptop, export the same two values and run
`pnpm build && pnpm deploy:web`.

## Pull request previews

Each pull request gets its own copy of the web app, a
[Cloudflare Worker Preview](https://developers.cloudflare.com/workers/previews/),
updated on every push. Open it with **View deployment** on the pull request. The
address, `pr-<number>-public-meetings.<account-subdomain>.workers.dev`, is
public but not indexed by search engines.

A preview has its own D1 database, `public-meetings-pr-<number>`, with the pull
request's migrations, the national directory and the browser tests' sample
meetings. It can't reach production's data. Email, the import queue and the
ingest Worker aren't connected, so sign-in links, imports and the plugin editor
don't work there, and changes to the ingest Worker aren't previewed.

`.github/workflows/preview.yml` runs `scripts/preview.ts` with the deploy job's
secret and variable. If `CLOUDFLARE_API_TOKEN` is stored in the `production`
environment instead of the repository, add it to the `preview` environment too.
Pull requests from forks get no preview, since they can't read the secret.
Closing a pull request deletes its preview and database. If you edit a migration
that a preview has already applied, close the pull request, wait for the Preview
workflow to finish, then reopen it to start from an empty database.

Previews don't start from a copy of production's database: it holds subscribers'
email addresses, accounts and sessions, and a preview is public and runs code
that hasn't been reviewed.

## License

Code: [GNU Affero General Public License v3.0 or later](LICENSE)
(AGPL-3.0-or-later), as is the [plugins repository][pr]. Data: CC-BY. Government
documents are linked, not copied or relicensed.

[pr]: https://github.com/open-minutes-project/plugins
