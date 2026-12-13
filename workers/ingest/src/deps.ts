/**
 * The import pipeline's dependencies, built from the Worker's bindings.
 */
import { createDb } from "@pma/db";
import { plugins } from "@pma/plugins";

import type { Env } from "./index.ts";
import { politeFetch } from "./polite.ts";
import type { ImportDeps } from "./run.ts";
import { openSandbox, type SandboxExports } from "./sandbox-open.ts";

export type { SandboxExports };

/**
 * Builds the pipeline's dependencies from the Worker's bindings.
 * @param env The bindings.
 * @param exports The Worker's own entrypoints, for sandboxes.
 * @returns The dependencies.
 */
export function deps(env: Env, exports: SandboxExports): ImportDeps {
  const sandbox = openSandbox(env, exports);
  return {
    ...(sandbox ? { sandbox } : {}),
    db: createDb(env.DB),
    d1: env.DB,
    blobs: env.RAW,
    documents: env.DOCUMENTS,
    plugins,
    fetch: politeFetch,
  };
}
