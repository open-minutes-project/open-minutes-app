# 0026. Accounts need no email address

Replaces "How readers sign in" in [ADR 0012](0012-roles-and-contributions.md).

## Context

Readers signed in with an emailed link, so every account held an address, and
every session an IP address and browser. Favorites and suggestions need neither
(#328). Admins already sign in with passkeys (ADR 0024).

## Decision

- **A passkey or a recovery code creates an account.** We ask for no name or
  address. The account gets a random name that its owner can't change, so nobody
  puts a real one there.
- **A code alone is enough** (Hunter, 2026-12-30). It serves shared and older
  devices, though a code can be copied or phished and a passkey can't. The
  passkey is offered first.
- **The recovery code is reusable**, 25 characters with 125 random bits. We
  store only its SHA-256 hash. It isn't mixed with `BETTER_AUTH_SECRET`, because
  rotating that secret would lock people out for good.
- **We can't restore a lost account.** Nothing proves whose it is, and the
  sign-up page says so before anything is created.
- **Emailed links no longer sign anyone in** (Hunter, 2026-12-31). They were to
  keep working for accounts that have an address, but only one existed. Such an
  account signs in with a passkey or code like any other. Its owner can remove
  the address after saving a code; that also deletes email updates sent there.
- **One switch.** `ACCOUNT_SIGN_UPS` in `apps/web/wrangler.jsonc` covers only
  creating accounts and removing an address. Existing accounts can always sign
  in, and can add a passkey or code, so closing it again locks nobody out.
- **A ticket stands between the bot check and Better Auth.** Its passkey
  endpoints can't run Turnstile or our limit of five accounts an hour per
  address. Our own route does, then issues a ticket that lasts five minutes and
  creates one account.
- **Changing how you sign in takes a sign-in from the last 10 minutes.** The
  passkey plugin's own check is off, since sign-up has no session, so
  `guardPasskeys` does it for everyone.
- **None of this reaches admin access.** A recovery code never opens an admin's
  account, registering a passkey never counts as a second factor, and a reader
  who is made an admin loses their old passkeys and code.
- **Only admins' sessions keep an IP address and browser.** Expired sessions,
  rate-limit counts and unfinished accounts are deleted hourly. Better Auth's
  `disableIpTracking` would also turn off its rate limits, so the session hook
  clears the address instead.

## Consequences

- Better Auth needs a unique address, so these accounts store one ending in
  `placeholder.invalid`. Code must read addresses through `contactEmail()`.
- An unfinished account is one with no passkey whose code was never saved.
  `first_confirmed_at` remembers that a code once was, so someone who makes a
  new code and closes the page keeps their account.
- Passkeys work only on the domain that made them. New accounts can't be created
  at the workers.dev address, and after a change of domain only recovery codes
  would still work (#281).
- Creating an account needs JavaScript.
