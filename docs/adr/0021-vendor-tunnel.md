# 0021. Metro's Legistar requests leave through a tunnel on an admin's computer

## Context

Legistar and CivicClerk answer 403 to every import from the ingest Worker
(#203). The same Legistar request, with the same User-Agent, is accepted from a
home connection, so both vendors most likely refuse Cloudflare Workers'
addresses. That may be deliberate. Hunter chose to go ahead for Metro, after a
trial on 2026-12-28 listed its meetings and downloaded an agenda this way.

## Decision

- **A Cloudflare Tunnel, not a second importer.** `cloudflared` runs on an
  admin's computer, and the ingest Worker reaches it through a `vpc_networks`
  binding, `VENDOR_TUNNEL`. The tunnel sits beneath the polite fetch, so ADR
  0010's User-Agent, request spacing and logging still apply.
- **Metro only.** `workers/ingest/src/vendor-tunnel.ts` lists the hosts and
  paths. Granicus's published terms cover its own website and say nothing about
  automated reading; none were found for the Legistar API. CivicPlus's terms bar
  access other than through its own interface, so CivicClerk sources stay off
  unless it gives permission.
- **Nothing else gets in.** The tunnel can reach whatever its computer can, the
  home network included. Only HTTPS reads of listed URLs use it, and each
  redirect is checked again.
- **A refusal stops the source.** A 401 or 403 to an import through the tunnel
  turns the source off and emails the admins. Never try another network or
  another name to get past it. If a vendor or government asks us to stop, turn
  the source off.
- **Off by default.** The deploy adds the binding only when `VENDOR_TUNNEL_ID`
  is set. Its token never leaves Cloudflare and that computer.

## Consequences

- An import fails while the computer is asleep or offline; a later one catches
  up, since each looks back 30 days. Three failures in a row send the usual
  alert. A failed tunnel never falls back to a direct request.
- The vendor sees the computer's home address, and could block it.
- Workers VPC, which provides the binding, is in beta.

## Considered Options

- **Tailscale**: a Worker can't join a tailnet in any supported way. Funnel
  would put a proxy we'd have to write and secure at a public address.
- **Importing on the computer**: needs a new job type, an upload API, and its
  own document checks and alerts.
- **Asking for permission**: still the sturdier fix, and it would make the
  tunnel unnecessary.
