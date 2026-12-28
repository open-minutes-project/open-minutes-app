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

Search places and public bodies at `/find`; `?show=bodies` lists every public
body here and `?show=places` every place with records here (`/bodies` and
`/jurisdictions` redirect to them). For the same places as JSON, use
`GET /api/directory?q=Kansas+City&state=mo&kind=city&page=1`. The query, state
(two-letter code), type and one-based page are optional, and `show=places` keeps
only places with records here. Results include the release year, total, page
size (25), page and rows. Each row has a Census ID or local jurisdiction ID, a
path for a linked place and a numeric tracking flag (1 when an enabled source
maps to a body), plus `population` or, for school districts, `enrollment` where
the Census lists it. Larger places come first; those without a size follow by
name. This endpoint serves the finder. Its response contains no request history.

The [Census Bureau's Government Units Listing][census] covers all 50 states and
DC. `packages/db/data/sources.json` records the release in use, its address and
checksum, and the totals the tests expect. Pension systems and mailing addresses
are excluded. There is no nationwide list of individual boards here. See
[ADR 0018](docs/adr/0018-national-discovery.md) for linking, requests and opt-in
rules.

### Refreshing the data

The Census Bureau publishes a new listing each September. The
[Refresh directory data](.github/workflows/directory-refresh.yml) workflow
checks for one on the 3rd of each month, rebuilds the listing and the ZIP code
file below, and opens a pull request when either changed. It reports the counts,
new, missing and renamed units, and any missing unit that is linked to a place
here (`scripts/lib/directory.ts`). Review those and merge.

- Actions can open the pull request only if **Allow GitHub Actions to create and
  approve pull requests** is on in the repository's Actions settings. Otherwise
  it opens an issue that links to the branch.
- GitHub turns off scheduled workflows in a public repository after 60 days
  without activity, and emails about failed ones.
- To refresh by hand, run the workflow from the Actions tab, or run
  `uv run --no-project --with openpyxl==3.1.5 --with pyreadr==0.5.6 python tools/directory/refresh.py report.md`.
- The deploy checks the snapshot digest after D1 migrations. A changed file
  triggers one transactional D1 file import, which can briefly pause database
  access. An unchanged snapshot is skipped. Actions records the totals and
  compares source IDs and schedule flags before and after the load. To revert a
  data release, restore the previous snapshot in Git and redeploy. Local edits
  and links survive a refresh.

### ZIP codes

The home page finds a visitor's county by ZIP code, from
`packages/db/data/zip-counties.json.gz`, which loads with the directory. Each
row is the share of a ZIP in one county, using the directory's county codes.

- The shares come from land areas in the Census Bureau's [2020 ZCTA-to-county
  file][zcta], read from a copy in the [sfcensus][] R package.
- New York City's five boroughs count as one, as in the directory.
- Connecticut's planning regions replaced its counties in 2022, so its shares
  are of people instead, from the ZIP-to-town lookup in the [cwi][] R package.
- Some ZIPs aren't in the Census file. They fall back to the visitor's city or
  state.

The same workflow rebuilds this file from both packages' current data. The
Census Bureau redraws these areas once a decade, so changes should be rare.

[zcta]:
  https://www.census.gov/programs-surveys/geography/technical-documentation/records-layout/2020-zcta-record-layout.html
[sfcensus]: https://github.com/mvanhala/sfcensus
[cwi]: https://github.com/CT-Data-Haven/cwi
[census]: https://www.census.gov/programs-surveys/gus/data/publicusefiles.html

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

## Admin MCP server

AI apps such as Claude can use the admin tools through the MCP server at
`https://openminutesproject.org/mcp`. Add that address to the app as a custom
connector; it sends you to `/admin/connect` to sign in and allow it. In Claude
Code:

```sh
claude mcp add --transport http open-minutes https://openminutesproject.org/mcp
```

See or disconnect your apps at `/admin/connections`.
[ADR 0019](docs/adr/0019-admin-mcp-server.md) covers how it works and what it
leaves out.

## Deploy

Pushes to `main` deploy from GitHub Actions. The deploy job needs:

- Secret `CLOUDFLARE_API_TOKEN` (Workers Scripts, D1, Workers R2 Storage,
  Queues: Edit; Account Settings: Read; and, for the `openminutesproject.org`
  zone, Workers Routes: Edit)
- Variable `CLOUDFLARE_ACCOUNT_ID`
- Optional variable `VENDOR_TUNNEL_ID`: the Cloudflare Tunnel that Metro's
  Legistar requests go through ([ADR 0023](docs/adr/0023-vendor-tunnel.md)).
  With it, the token also needs the Connectivity Directory Admin permission.
  Unset it and redeploy to turn the tunnel off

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

## License

Code: [GNU Affero General Public License v3.0 or later](LICENSE)
(AGPL-3.0-or-later), as is the [plugins repository][pr]. Data: CC-BY. Government
documents are linked, not copied or relicensed.

[pr]: https://github.com/open-minutes-project/plugins
