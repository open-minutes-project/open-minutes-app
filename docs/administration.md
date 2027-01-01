# Administration

How admins get an account, protect it, and connect AI apps to the admin tools.

## Admin sign-in

The owner signs in at `/admin/sign-in`. Admin accounts are made with
`pnpm admin:create`, which hashes the password and writes the account straight
into D1. Add `--remote` to create the production admin. It needs `cf` pointed at
the account CI deploys to: export `CLOUDFLARE_ACCOUNT_ID` (the repo variable's
value), then either run `pnpm --filter @pma/web-worker exec cf auth login` or
export `CLOUDFLARE_API_TOKEN`. Without the account ID, `cf` may search another
account you belong to and report that the database doesn't exist. Running it
again for the same email resets the password and signs out every session. How
Better Auth's tables fit with the migrations is in
[ADR 0007](adr/0007-auth-schema-in-app-migrations.md).

## Passkeys

After setting up your authenticator app, add a passkey at `/admin/security`. Use
HTTPS (or localhost) on the same host where you plan to sign in. Choose **Use a
passkey** at `/admin/sign-in` and verify with your device or security key. This
replaces both the password and code for that sign-in. Keep your password,
authenticator and backup codes for recovery.

Adding or removing a passkey requires verification within the last 10 minutes.
Remove lost keys on the security page. Signing out everywhere or changing the
password leaves passkeys registered. Turning off the second factor or using
`--reset-second-factor` removes them all.

## Accounts for everyone else

`ACCOUNT_SIGN_UPS` in `workers/web/cloudflare.config.ts` decides whether
visitors can create an account with a passkey or a recovery code
([ADR 0026](adr/0026-accounts-without-an-email-address.md)). `open` lets them.
Anything else closes it. People who already have an account can sign in either
way.

Accounts without an email address appear under a random name on the People page.
Nobody can restore one whose owner has lost every passkey and the recovery code,
because nothing proves whose it is.

People export or delete their own account at `/account`
([ADR 0027](adr/0027-exporting-and-deleting-accounts.md)). A deleted account
leaves the People page. Where its suggestions or corrections remain, they show
"Deleted account". Admin accounts can't be deleted there.

### Browser notifications

The first deploy with notifications makes their signing key, the ingest Worker's
`PUSH_SIGNING_KEY` secret, so there's nothing to set up. Each hour's run
publishes its public half, so people can turn notifications on within an hour of
that deploy. Browsers accept messages only from the key they signed up with. If
the secret is ever deleted or replaced, every device is forgotten and people
have to turn notifications on again.

Pause them on the Schedule page, which also shows how many were sent and failed
in the last 30 days. Nothing shows admins who gets them or about what.

### Restoring the database

Restoring D1 to an earlier time brings back accounts deleted since then. Save
the list of deleted accounts first. `cf` can't export, so this uses Wrangler,
which signs in with its own `wrangler login` or `CLOUDFLARE_API_TOKEN`:

```sh
pnpm --filter @pma/web exec wrangler d1 export public-meetings --remote --no-schema \
  --table account_deletion --output account-deletions.sql
```

After restoring, put it back. Rows that are already there cause an error, so
change `INSERT INTO` to `INSERT OR IGNORE INTO` in the file:

```sh
pnpm --filter @pma/web exec wrangler d1 execute public-meetings --remote \
  --file account-deletions.sql
```

The ingest Worker then deletes those accounts again within the hour.

## Reviewing suggestions

Everything people send waits at `/review`, and nothing they send shows on the
site until you approve it
([ADR 0028](adr/0028-suggestions-from-any-account.md)). Each one says whether a
reader or a contributor sent it, and you can filter by either. The sender sees
your decision and your note on `/account`.

**Wrong links.** Reports of the same link appear together, and you decide them
once:

- "Replace the link" uses a suggested address, or one you type. Imports keep it
  from then on. Open the address yourself first: we don't check it before you
  approve, and we mark sites we don't know.
- "Mark as handled" closes the reports without changing the link.
- "Reject" closes them and needs a note.

If the new link is a different recording, transcribe the meeting again, because
the old transcript stays.

**Speakers' names.** If a suggestion names a member of the public, choose
"Reject and remove wording". That erases the names and the sender's note.

**Too many suggestions.** "Stop suggestions from readers" on `/review` takes
effect at once. Contributors can still send theirs, and those already waiting
stay in the queue. Suspending someone on the People page rejects everything they
have waiting.

## Second factor

Set one up at `/admin/security` with any authenticator app, and keep the backup
codes away from the computer you sign in with. After that, signing in with a
password always takes a code. Connecting an app, approving a transcription
worker, activating plugin code and changing the second factor require
verification within the last 10 minutes, and an admin session ends after 12
hours ([ADR 0024](adr/0024-admin-second-factor.md)).

An admin without a second factor can only reach the page that sets one up. That
includes an account just made with `pnpm admin:create`. `ADMIN_MFA` in
`workers/web/cloudflare.config.ts` sets this: `required` on the live site, or
`enroll` to let such an admin in and ask them to set one up.
`apps/web/.dev.vars.example` uses `enroll`, so add that line to an older
`apps/web/.dev.vars`.

### Getting back in

- **Lost the app:** sign in with a backup code, then turn the second factor off
  and set it up again.
- **Lost the app and the codes:** from a computer with Cloudflare access, run
  the command below. It sets a new password, removes the second factor, signs
  out every session and disconnects your apps. It doesn't need the site or any
  connected app to be working.

  ```sh
  pnpm admin:create --email you@example.org --reset-second-factor --remote
  ```

- **Someone else may have your password:** use "Sign out everywhere and
  disconnect apps" at `/admin/security`, then set a new password with
  `pnpm admin:create`. Neither stops transcription workers, which have their own
  access: revoke any you don't trust at `/admin/transcription`. If a Cloudflare
  token may have leaked too, replace it in Cloudflare.

To practice recovery safely, run the same command without `--remote` against a
local site and a made-up address.

## Admin MCP server

AI apps such as Claude can use the admin tools through the MCP server at
`https://openminutesproject.org/mcp`. Add that address to the app as a custom
connector; it sends you to `/admin/connect` to sign in and allow it. In Claude
Code:

```sh
claude mcp add --transport http open-minutes https://openminutesproject.org/mcp
```

An app can search and read what the site publishes. Tick more on that page only
if you want it to see how imports are doing, read the review queue, or ask for
changes. To give it more later, disconnect it and connect it again.

An app never changes anything by itself. It asks, and gives you a link to
`/admin/approvals`, which shows what would change. Approve it there, then tell
the app to go ahead within 15 minutes. If a record changed in the meantime,
nothing happens and the app has to ask again. Read what you approve: apps read
text from the public, which can try to steer them.

To disconnect an app, open `/admin/connections` on the site and choose
Disconnect. It stops working at once, and changes it was waiting to make are
cancelled. You don't need the app for this.

[ADR 0019](adr/0019-admin-mcp-server.md) covers how it works and what it leaves
out, and [ADR 0025](adr/0025-mcp-access-and-approvals.md) covers access and
approvals.
