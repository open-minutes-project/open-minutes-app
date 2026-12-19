# The SDK and plugins live in their own public repository

Hunter wants contributors to add sources without touching the app (PLAN.md, ADR
0011), and on 2026-12-14 created the public
[open-minutes-project/plugins](https://github.com/open-minutes-project/plugins)
repository for them.

## Decision

- **What moved.** Every `plugins/source-*` package and the SDK
  (`packages/source-sdk`), with their git history, fixtures and tests. The SDK
  moved too because a public repository can't install a package from this
  private one, and plugin authors need it to build and test. The plugins
  repository has its own CI, the same lint, format and spelling rules, and
  originally the MIT license (superseded by ADR 0016). Package names
  (`@pma/source-*`) didn't change.
- **How the app gets it.** `pnpm plugins` (`scripts/plugins.ts`) checks the
  repository out into `plugins/` at the commit pinned in `plugins.json`, before
  `pnpm install`; CI does the same in every job. `plugins/` is gitignored, so
  `plugins/source-sdk` and `plugins/source-*` are workspace packages exactly as
  before, and nothing that imports them or bundles them for sandboxes changed.
  Deploys use the pinned commit, so a merge in the plugins repository reaches
  production only through a PR here that bumps the pin (`pnpm plugins:update`).
- **Checks.** This repository's lint, format, spelling and unit tests skip
  `plugins/`; the plugins repository runs its own. `pnpm typecheck` still covers
  the plugin packages, so an SDK change that breaks the app fails here.

Rejected: a git submodule (the plugins repository uses SHA-256 object names,
which a SHA-1 repository can't record as a submodule); publishing the SDK to npm
(needs an npm org and a release step, for no gain while one app consumes it);
keeping the SDK here and copying it into the plugins repository (two copies
drift).

The SDK also holds host code the app uses directly (polite fetch, the sandbox
protocol). It could move back here later, leaving only the plugin-facing
interface and test kit in the plugins repository.
