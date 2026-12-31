# Deployment

How the site at <https://openminutesproject.org> is deployed and what the deploy
needs.

Pushes to `main` deploy from GitHub Actions. The deploy job needs:

- Secret `CLOUDFLARE_API_TOKEN`, stored in the `production` environment rather
  than the repository, with the permissions below
- Variable `CLOUDFLARE_ACCOUNT_ID`
- Optional variable `VENDOR_TUNNEL_ID`: the Cloudflare Tunnel that Metro's
  Legistar requests go through ([ADR 0023](adr/0023-vendor-tunnel.md)). Unset it
  and redeploy to turn the tunnel off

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
`pnpm build && pnpm release:manifest && pnpm deploy:web`. The checkout can't
have uncommitted changes.

## What the token needs

Limit the token to this one account and the `openminutesproject.org` zone.

| Permission                    | Scope   | For                                                       |
| ----------------------------- | ------- | --------------------------------------------------------- |
| Workers Scripts: Edit         | Account | Every deploy                                              |
| Workers Routes: Edit          | Zone    | Every deploy, for the custom domain                       |
| Account Settings: Read        | Account | Every deploy                                              |
| D1: Edit                      | Account | Migrations and directory data; creating the database once |
| Workers R2 Storage: Edit      | Account | Checking the bucket; creating it once                     |
| Queues: Edit                  | Account | Checking the queue; creating it once                      |
| Turnstile: Edit               | Account | First deploy only, for the sign-in widget                 |
| Connectivity Directory: Admin | Account | Only while `VENDOR_TUNNEL_ID` is set                      |

Remove the last two when they don't apply. R2 and Queues can drop to Read once
the bucket and queue exist; a deploy that adds a new one then fails before it
changes either Worker.

## How a release is protected

Only the step that runs `pnpm deploy:web` gets the token. Everything before it
(checkout, tools, plugins, packages, the build) runs without one.

The build job writes `release/manifest.json`: the app and plugins commits, and
digests of the lockfile and of every built file. The browser tests run on that
build. The deploy job then checks that its own checkout and files match, and
stops if a file is missing or changed or the plugins are at another commit. It
also needs every check to have passed. On pull requests, the "Rehearse the
deploy" job runs the same steps with made-up credentials and sends nothing. It
also builds both Workers with [`cf`](https://developers.cloudflare.com/cf/),
which will replace Wrangler.

Actions are pinned to full commit IDs. Renovate proposes updates to them and to
packages, and opens pull requests for published vulnerabilities; review what
changed before merging. The build also saves `dependencies.cdx.json`, a list of
every package in CycloneDX format.

## What's live

Each deploy leaves a record on its run in GitHub Actions, in the summary and as
the `release-record` file (kept 90 days): commits, digests, the last migration
before and after, the version of each plugin that runs, and the version ID of
both Workers. Each Worker version in Cloudflare also carries the commits in its
message. The record holds no account, database or tunnel IDs.

To check that what's live is what the record says, download the file, point
wrangler at the account as for `pnpm admin:create`, and run:

```sh
pnpm release:compare release/record.json
```

It only reads. It lists each difference, such as a Worker deployed since or a
plugin version an admin has activated, and fails if there are any.

## Settings to check in private

These live in GitHub and Cloudflare, not in this repository. Check them when
someone joins or leaves, and record only that it was done:

- The `production` environment allows only `main`, and holds the Cloudflare
  token; the repository's own secrets don't.
- The rules for `main` require a pull request and the checks "Unit tests" and
  "Lint, typecheck, build, e2e". Know who and which apps can bypass them.
- Actions' own token is read-only by default. The directory refresh asks for
  write access only in the job that opens its pull request.
- Dependabot alerts are on, for Renovate to act on.
- The token has only the permissions above, and an end date.
