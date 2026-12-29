# 0024. Admins must show a second factor

## Context

An admin's password opens everything: people, publishing, plugin code that runs
in the import Worker, and connections for AI apps and transcription workers. A
second factor existed, but the admin home only suggested it (ADR 0012), and
nothing checked it again later (#274).

## Decision

- **The server decides.** `assuranceNeed` in `packages/auth/src/assurance.ts`
  says what a session still owes: `enroll`, `verify` or `sign-in`. Every admin
  route, and every other route where an admin has extra power, refuses until it
  owes nothing. Pages only read the answer to show the right form.
- **In two stages.** The `ADMIN_MFA` variable in `apps/web/wrangler.jsonc` is
  `enroll` or `required`. At `enroll`, an admin without a second factor still
  gets in and is asked to set one up. At `required` they can only reach the page
  that sets it up. Anything else, or nothing, means `required`. An admin who has
  a second factor must always show it.
- **An admin's session lasts 12 hours**, counted from signing in.
- **Some steps take a code from the last 10 minutes**: connecting an app,
  approving a transcription worker, activating plugin code, turning the second
  factor off and making new backup codes. Setting it up or turning it off ends
  the admin's other sessions.
- **No remembered devices.** Better Auth's trusted devices are refused, and its
  endpoints for showing the secret again or changing a password are closed.
- **Recovery never depends on a connected app.** Backup codes come first. After
  that, `pnpm admin:create --reset-second-factor --remote` works from a computer
  with Cloudflare access. Both are in
  [Administration](../administration.md#getting-back-in).
- **A reset ends what a session started**: sessions, connected apps and their
  waiting changes, and worker codes not yet used. Transcription workers and
  Cloudflare tokens outlive it, so the reset lists the workers to review.
- **Security events are audited** by who, when and outcome, for failures too.
  They never hold a code, secret, backup code or token.

## Consequences

- Moving to `required` is a one-word change, made once every admin has set up a
  second factor and tried a backup code. Going back is the same change.
- Whoever holds Cloudflare access can reset an admin, so that account needs a
  second factor of its own.
