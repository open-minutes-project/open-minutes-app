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
   (stored under `apps/web/.wrangler/`).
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

## Admin sign-in

The owner signs in at `/admin/sign-in`. There is no public sign-up: accounts are
made with `pnpm admin:create`, which hashes the password and writes the account
straight into D1. Add `--remote` to create the production admin. It needs
wrangler pointed at the account CI deploys to: export `CLOUDFLARE_ACCOUNT_ID`
(the repo variable's value), then either `wrangler login` or export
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

### Previews

Every pull request gets a **Worker Preview**: an isolated, production-like
deployment of the web app on its own `workers.dev` URL
(`pr-<n>-public-meetings.<account-subdomain>.workers.dev`), commented on the PR
by the `preview` job in `.github/workflows/ci.yml`. Previews are public but send
`X-Robots-Tag: noindex`, so they stay out of search indexes. They share one
preview database (`public-meetings-preview`) and queue
(`public-meetings-imports-preview`), both created by CI and isolated from
production; the preview's `DB` and `IMPORT_QUEUE` bindings point at them (the
`previews` block in `apps/web/wrangler.jsonc`). The preview has no `INGEST`
service binding (a service binding from a preview would reach the _deployed_
ingest Worker) and no email binding, so the admin plugin editor answers its
clear 503 and sign-in links are logged instead of sent.

To run a preview locally, export the same two values as the deploy, then:

```sh
pnpm build
pnpm preview --pr 123   # deploys pr-123 and prints its URL
```

`pnpm preview` looks up or creates the preview database and queue, applies all
migrations, seeds the database from the e2e fixtures, and creates the e2e admin
(the credentials are public in `playwright.config.ts`), so a preview looks like
the e2e server and its admin can be signed into. Delete a preview with
`pnpm exec wrangler preview delete --name pr-123 --skip-confirmation`. The
ingest Worker is out of scope for previews: its `fetch()` answers 404 and its
Cron and Queue triggers can't target a Preview, so its code is unit-tested and a
branch that needs to exercise it runs `wrangler dev` locally.

## License

Code: [GNU Affero General Public License v3.0 or later](LICENSE)
(AGPL-3.0-or-later), as is the [plugins repository][pr]. Data: CC-BY. Government
documents are linked, not copied or relicensed.

[pr]: https://github.com/open-minutes-project/plugins
