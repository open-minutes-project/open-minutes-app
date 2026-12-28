# Deployment

How the site at <https://openminutesproject.org> is deployed and what the deploy
needs.

Pushes to `main` deploy from GitHub Actions. The deploy job needs:

- Secret `CLOUDFLARE_API_TOKEN` (Workers Scripts, D1, Workers R2 Storage,
  Queues: Edit; Account Settings: Read; and, for the `openminutesproject.org`
  zone, Workers Routes: Edit)
- Variable `CLOUDFLARE_ACCOUNT_ID`
- Optional variable `VENDOR_TUNNEL_ID`: the Cloudflare Tunnel that Metro's
  Legistar requests go through ([ADR 0023](adr/0023-vendor-tunnel.md)). With it,
  the token also needs the Connectivity Directory Admin permission. Unset it and
  redeploy to turn the tunnel off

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
