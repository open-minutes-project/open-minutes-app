# 0016: AGPL-3.0-or-later for the code

## Context

The app had no code license, and the plugins repository was MIT (ADR 0014). The
app is a hosted service, so a permissive license, or the plain GPL, would let
someone run a modified copy as a service and keep the changes private.

## Decision

- Both repositories are licensed AGPL-3.0-or-later: anyone who runs a modified
  version for users over a network must offer those users the source.
- The data stays CC-BY (PLAN.md, Licensing); government documents are linked,
  not relicensed.
- Plugin repository history up to this change was published under MIT and stays
  available under it. New commits are AGPL.

## Consequences

- Plugins and the SDK are AGPL, so plugins written for this app are covered
  too, as the app imports them.
- Outside contributions are accepted under the same license.
