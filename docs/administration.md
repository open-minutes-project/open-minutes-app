# Administration

How admins get an account and connect AI apps to the admin tools.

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
[ADR 0007](adr/0007-auth-schema-in-app-migrations.md).

## Admin MCP server

AI apps such as Claude can use the admin tools through the MCP server at
`https://openminutesproject.org/mcp`. Add that address to the app as a custom
connector; it sends you to `/admin/connect` to sign in and allow it. In Claude
Code:

```sh
claude mcp add --transport http open-minutes https://openminutesproject.org/mcp
```

See or disconnect your apps at `/admin/connections`.
[ADR 0019](adr/0019-admin-mcp-server.md) covers how it works and what it leaves
out.
