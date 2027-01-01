# Development

How to run the app on your own computer, and what's where in the code. For how
the site is hosted, see [deployment.md](deployment.md).

The app is built with Nuxt and runs on Cloudflare Workers. Its database is D1
(SQLite), queried through Kysely. The code is a pnpm monorepo, with tool
versions pinned by mise.

## Local setup

1. Install [mise](https://mise.jdx.dev/), then run `mise install` in the repo to
   get the pinned Node, pnpm, shellcheck, and shfmt.
2. `pnpm plugins` to check out the [plugins repository][pr] (the plugin SDK and
   every source plugin) into `plugins/` at the commit pinned in `plugins.json`,
   then `pnpm install`
3. `pnpm --filter @pma/web migrate:local` to create the local D1 database
   (stored under `workers/web/.cloudflare/`). Then run `pnpm directory:load` to
   load the national directory into local D1.
4. `cp apps/web/.dev.vars.example apps/web/.dev.vars` for the local auth secret.
5. `pnpm admin:create --email you@example.org --name "Your Name"` to make a
   local admin (it asks for a password).
6. `pnpm dev`, then open <http://localhost:3000>. Admin pages are under
   `/admin`.

`nuxt dev` emulates the Cloudflare bindings in
`workers/web/cloudflare.config.ts` locally. It reads the same local D1 as the
production build that `pnpm --filter @pma/web preview` serves with
[`cf`](https://developers.cloudflare.com/cf/), the Cloudflare CLI. Both take
secrets from `apps/web/.dev.vars`.

Wrangler, the older CLI, still does what `cf` can't:

- `cf` bundles the Workers with it.
- `pnpm directory:load` and deploys load the national directory with it, and
  [restoring the database](administration.md#restoring-the-database) exports a
  table. `cf` has no bulk import or export.
- `nuxt dev` and the unit tests get their bindings from it. For `nuxt dev`,
  `scripts/lib/wrangler.ts` writes its config from `cloudflare.config.ts`.

## Layout

| Path               | What                                          |
| ------------------ | --------------------------------------------- |
| `apps/web`         | Nuxt app (public site and admin)              |
| `workers/ingest`   | Import Worker for scheduled source runs       |
| `workers/web`      | Config to serve and deploy the web app        |
| `packages/db`      | Schema types, queries, and D1 migrations      |
| `packages/auth`    | Admin sign-in (Better Auth)                   |
| `packages/email`   | Email sending, logging, and templates         |
| `packages/feeds`   | iCalendar and RSS feed builders               |
| `packages/legal`   | Open meetings acts, citations, time zones     |
| `packages/plugins` | Plugin registry                               |
| `plugins/`         | SDK and source plugins, from [their repo][pr] |
| `e2e/`             | Playwright tests against the production build |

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
| `pnpm db:local <file.sql>`       | Run SQL files on the local database                |
| `pnpm --filter @pma/web preview` | Serve the production build at port 3000            |

`pnpm test:e2e` needs `pnpm build` first and a Playwright browser
(`pnpm exec playwright install chromium`). Run `pnpm build:plugins` before
`pnpm --filter @pma/ingest dev`: the ingest Worker imports the generated plugin
bundles ([ADR 0011](adr/0011-sandboxed-plugins-and-host-routing.md)). That
Worker uses Workers AI, which has no local version, so sign in with
`pnpm --filter @pma/ingest exec cf auth login` first.

## Migrations

Migrations are plain SQL files in `packages/db/migrations`, applied with
[`cf d1 migrations`](https://developers.cloudflare.com/d1/reference/migrations/).

- New migration: `pnpm db:migration <snake_case_name>` creates
  `YYYYMMDDHHMMSS_name.sql` (UTC), so parallel branches never pick the same
  name. Write the SQL, then update the Kysely types in
  `packages/db/src/schema.ts`. Don't use `cf d1 migrations create`: it numbers
  files `NNNN_`, which collide between branches.
- Apply locally: `pnpm --filter @pma/web migrate:local`
- Apply to production: done by the [deploy](deployment.md). To run it by hand,
  use `pnpm deploy:web`, which resolves the database ID first.

[pr]: https://github.com/open-minutes-project/plugins
