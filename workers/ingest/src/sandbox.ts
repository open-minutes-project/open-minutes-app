/**
 * Runs plugins in sandboxes (Cloudflare Dynamic Workers): each plugin's code
 * is loaded from the database (a version saved in the admin editor) or from
 * the bundles built from `plugins/`, and called over RPC with the protocol in
 * `@pma/source-sdk` (`callPlugin`). The sandbox's network goes through the
 * host's polite-fetch gateway, so rate limits, robots.txt handling and the
 * User-Agent hold for code the host didn't review.
 *
 * The classes the runtime needs from `cloudflare:workers` (the gateway and
 * the cache target) live in `entrypoints.ts`, so this module runs in tests.
 */
import type { Db } from "@pma/db";
import {
  sandboxEntrySource,
  z,
  type BodyListing,
  type CallLogLine,
  type ConfigCheck,
  type GetMeetingResult,
  type ListMeetingsResult,
  type PluginCache,
  type PluginCall,
  type PluginCallResult,
  type PluginContext,
  type PluginLogger,
  type PluginSummary,
  type SourcePlugin,
} from "@pma/source-sdk";

/** The sandbox's RPC surface, as `sandboxEntrySource` defines it. */
export interface PluginEntryStub {
  describe(): Promise<PluginSummary>;
  check(config: unknown): Promise<ConfigCheck>;
  call(
    request: PluginCall,
    now: string,
    cache: PluginCache,
  ): Promise<PluginCallResult>;
}

/** Plugin code to load, with the hash that names its sandbox. */
export interface PluginCode {
  pluginId: string;
  code: string;
  sha256: string;
  /** `editor` for a version saved in the admin, `repository` for bundles. */
  origin: "editor" | "repository";
}

/** What loads sandboxes: the Worker Loader binding plus the host's pieces. */
export interface SandboxDeps {
  db: Db;
  /** Opens (or reuses) the sandbox for some code. */
  open(code: PluginCode): PluginEntryStub;
  /** Plugins built from the repository, by ID. */
  bundles: Readonly<Record<string, string>>;
  /** Wraps a cache so it can be passed over RPC. */
  rpcCache(cache: PluginCache): PluginCache;
}

/**
 * Hex SHA-256 of some text.
 * @param text The text.
 * @returns The digest.
 */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * The code a plugin runs: its active version saved in the admin editor, or
 * else the bundle built from the repository.
 * @param deps The database and bundles.
 * @param pluginId The plugin.
 * @returns The code, or undefined for an unknown plugin.
 */
export async function loadPluginCode(
  deps: Pick<SandboxDeps, "db" | "bundles">,
  pluginId: string,
): Promise<PluginCode | undefined> {
  const saved = await deps.db
    .selectFrom("plugin_version")
    .select(["code", "sha256"])
    .where("plugin_id", "=", pluginId)
    .where("status", "=", "active")
    .executeTakeFirst();
  if (saved) return { pluginId, ...saved, origin: "editor" };
  const code = deps.bundles[pluginId];
  if (code === undefined) return undefined;
  return {
    pluginId,
    code,
    sha256: await sha256Hex(code),
    origin: "repository",
  };
}

/**
 * Copies a call's log lines to the run's logger.
 * @param log The run's logger.
 * @param lines What the plugin logged.
 */
function forwardLog(log: PluginLogger, lines: readonly CallLogLine[]): void {
  for (const line of lines) log[line.level](line.message, line.fields);
}

/**
 * Makes one call into the sandbox, turning a failure back into an error.
 * @param entry The sandbox.
 * @param request The call.
 * @param ctx The run's context; its settings go with the call.
 * @param rpcCache Wraps the cache for RPC.
 * @returns What the plugin returned.
 */
async function invoke(
  entry: PluginEntryStub,
  request: PluginCall,
  ctx: PluginContext<unknown>,
  rpcCache: SandboxDeps["rpcCache"],
): Promise<unknown> {
  const result = await entry.call(
    request,
    ctx.now().toISOString(),
    rpcCache(ctx.cache),
  );
  forwardLog(ctx.log, result.log);
  if (result.ok) return result.value;
  const issues = result.issues?.map((i) => `\n  ${i}`).join("") ?? "";
  throw new Error(`${result.error}${issues}`);
}

/**
 * A plugin whose code runs in a sandbox, behind the same interface as a
 * bundled one. The host can't see its settings schema, so it passes settings
 * through and the sandbox checks them on every call.
 * @param entry The sandbox.
 * @param summary What the sandbox said about itself.
 * @param rpcCache Wraps the cache for RPC.
 * @returns The plugin.
 */
export function sandboxedPlugin(
  entry: PluginEntryStub,
  summary: PluginSummary,
  rpcCache: SandboxDeps["rpcCache"],
): SourcePlugin<unknown> {
  return {
    id: summary.id,
    version: summary.version,
    configSchema: z.unknown(),
    // Only the sandbox knows; ask it with a `tenant` call when needed.
    tenant: () => "",
    async listMeetings(ctx, range) {
      const config = ctx.config;
      return (await invoke(
        entry,
        { method: "listMeetings", config, range },
        ctx,
        rpcCache,
      )) as ListMeetingsResult;
    },
    async getMeeting(ctx, ref) {
      const config = ctx.config;
      return (await invoke(
        entry,
        { method: "getMeeting", config, ref },
        ctx,
        rpcCache,
      )) as GetMeetingResult;
    },
    async listBodies(ctx) {
      const config = ctx.config;
      return (await invoke(
        entry,
        { method: "listBodies", config },
        ctx,
        rpcCache,
      )) as BodyListing[];
    },
  };
}

/**
 * Finds a plugin's code and opens its sandbox.
 * @param deps The sandbox's dependencies.
 * @param pluginId The plugin.
 * @returns The plugin, or undefined when no code exists for it.
 */
export async function resolveSandboxed(
  deps: SandboxDeps,
  pluginId: string,
): Promise<SourcePlugin<unknown> | undefined> {
  const code = await loadPluginCode(deps, pluginId);
  if (!code) return undefined;
  const entry = deps.open(code);
  const summary = await entry.describe();
  if (summary.id !== pluginId) {
    throw new Error(
      `the code saved for "${pluginId}" declares plugin "${summary.id}"`,
    );
  }
  return sandboxedPlugin(entry, summary, deps.rpcCache);
}

/** The sandbox's entry module, re-exported for the loader. */
export { sandboxEntrySource };
