/**
 * Opens plugin sandboxes (Dynamic Workers) with the Worker Loader binding:
 * the SDK and the plugin's code as modules, the polite-fetch gateway as
 * their only network.
 */
import { createDb } from "@pma/db";
import { sandboxEntrySource } from "@pma/source-sdk";

import { plugins as bundles, sdk } from "../generated/bundles.js";
import { CacheTarget } from "./cache-target.ts";
import type { PluginCode, PluginEntryStub, SandboxDeps } from "./sandbox.ts";

/** The bindings sandboxes need. */
export interface SandboxEnv {
  DB: D1Database;
  LOADER?: WorkerLoader;
  /** "off" runs plugins in this Worker instead of in sandboxes. */
  PLUGIN_SANDBOX?: string;
}

/** The Worker's own entrypoints a sandbox needs, from `ctx.exports`. */
export interface SandboxExports {
  PoliteGateway: Fetcher;
}

/**
 * The sandbox dependencies for this Worker, or undefined when sandboxes are
 * off or the Worker Loader binding is missing (local tests).
 * @param env The bindings.
 * @param exports The Worker's own entrypoints (`ctx.exports`).
 * @returns The dependencies.
 */
export function openSandbox(
  env: SandboxEnv,
  exports: SandboxExports,
): SandboxDeps | undefined {
  const loader = env.LOADER;
  if (!loader || env.PLUGIN_SANDBOX === "off") return undefined;
  return {
    db: createDb(env.DB),
    bundles,
    rpcCache: (cache) => new CacheTarget(cache),
    open: (code: PluginCode) =>
      loader
        .get(`${code.pluginId}@${code.sha256}`, () => ({
          compatibilityDate: "2026-12-01",
          compatibilityFlags: ["nodejs_compat"],
          mainModule: "entry.js",
          modules: {
            "entry.js": sandboxEntrySource,
            "plugin.js": code.code,
            "@pma/source-sdk": { js: sdk },
          },
          globalOutbound: exports.PoliteGateway,
        }))
        .getEntrypoint("PluginEntry") as unknown as PluginEntryStub,
  };
}
