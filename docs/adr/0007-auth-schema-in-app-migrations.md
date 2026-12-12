# Better Auth's tables are created by our numbered migrations, not by Better Auth

Admin sign-in uses [Better Auth](https://www.better-auth.com/) through its
Kysely adapter, handed the app's own Kysely instance over D1 (`@pma/auth`). Its
tables (`auth_user`, `auth_session`, `auth_account`, `auth_verification`,
`auth_rate_limit`) are created by ordinary SQL files in
`packages/db/migrations`, applied by `wrangler d1 migrations apply` like every
other table, and typed in `packages/db/src/schema.ts`. Better Auth's own
`migrate` command is never run.

To keep the two in step, a unit test (`packages/auth/src/index.test.ts`) applies
every migration to an in-memory D1 and asks Better Auth's `getMigrations()` what
it would still create or add for `authOptions()`. Anything but "nothing" fails
`pnpm test`. So when a Better Auth upgrade or a new option (a plugin, an extra
field) needs schema, the test names the missing tables and columns; write them
as the next numbered migration. `getMigrations().compileMigrations()` prints a
starting point, which we edit to match our conventions: STRICT tables, TEXT for
dates (Better Auth writes ISO 8601 strings on SQLite), INTEGER for epoch
milliseconds.

Naming follows the rest of the schema: tables are prefixed `auth_` so they sort
together and can't collide with domain tables such as a future `person`, and
columns are snake_case through Better Auth's `fields` mapping. Their IDs are
Better Auth's, not TypeIDs (ADR 0002): accounts never appear in public URLs.

## Accounts

There is no public sign-up (`disableSignUp`). `pnpm admin:create` hashes a
password with Better Auth's own `hashPassword` and writes the user and its
credential account with `wrangler d1 execute`, locally or with `--remote`. Only
users whose `role` is `admin` reach admin pages and `/api/admin/`; the column
defaults to `user`, so a row created any other way gets nothing.

## Considered Options

- **Better Auth's `migrate` at deploy time**: one less file to write, but it
  diffs and alters the live schema itself, outside wrangler's migration history,
  and on SQLite it can't express everything (it only adds columns), so the two
  histories would drift with no record of what ran.
- **Better Auth's default table and column names** (`user`, `emailVerified`): no
  mapping to maintain, but `user` is a reserved-ish word, and camelCase columns
  would be the only ones in the schema.
- **An admin plugin, or sign-up for the first visitor**: the plugin adds bans
  and impersonation we don't need; "first visitor becomes admin" leaves a window
  on every fresh deploy.
