# 0019. An MCP server for admins, signed in with OAuth

Changed by [ADR 0025](0025-mcp-access-and-approvals.md): apps read by default,
and each change waits for an approval.

## Context

Much of the admin's work is reading a queue, looking something up and making a
few related changes: answering a request for a new public body, fixing a source,
starting a backfill. An AI app can do that well if it can use the admin tools.
The Model Context Protocol (MCP) is how such apps connect.

## Decision

- The web Worker serves MCP at `/mcp`. Each request stands alone; there are no
  MCP sessions. Apps using the 2025 protocol are answered too.
- Tools (`apps/web/server/mcp/`) call this site's own API in-process, as the
  admin. They hold no rules of their own, so validation, field locks, stale-edit
  checks and audit events are the same as from the pages. A new admin feature
  needs an API route first, then a tool.
- Tools cover look-ups, the review queue, places, bodies, meetings, press,
  sources, imports, backfills and transcription. They leave out people's roles,
  plugin code, transcription worker enrollment and the transcription engine.
- Better Auth is the OAuth server (`packages/auth/src/mcp.ts`), in an instance
  of its own so other requests don't load it. Only the endpoints in
  `MCP_AUTH_ENDPOINTS` are reachable. Its tables are migrations, as in ADR 0007.
- Apps identify themselves by the address of a metadata document they publish.
  Open registration, which MCP has deprecated, stays off.
- An admin signs in as usual, second factor included, and approves the app at
  `/admin/connect`. The page names the document's host, since an app's name is
  only what it says about itself.
- A token works only at `/mcp`, for an hour, and is refreshed. Each request also
  checks that the approval still stands and the person is still an admin, so
  disconnecting at `/admin/connections` or suspending an admin works at once.

## Consequences

- Text from the public and from other websites reaches the admin's AI app, and
  could try to steer it. The server's instructions say to treat it as
  information and to check with the admin before acting on a request. Tools say
  whether they only read or can't be undone, so apps can ask first. People's
  names and email addresses are left out of the review queue.
- Changes are audited under the admin's name; ADR 0025 adds an entry naming the
  app.
- Each call costs a few more D1 reads than the same page, for the signing key,
  approval and person.
