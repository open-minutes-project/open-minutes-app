import { createDb, type Db } from "@pma/db";
import type {
  BodyListing,
  ConfigCheck,
  DateRange,
  PluginCallResult,
  PluginSummary,
} from "@pma/source-sdk";
/**
 * What the web app's admin pages ask of plugin code, over a service binding:
 * describe, check settings, test-run, detect a URL, list a platform's
 * bodies. Nothing here writes to the database.
 */
import { WorkerEntrypoint } from "cloudflare:workers";

import { plugins as bundles } from "../generated/bundles.js";
import { memoryCache } from "./cache-target.ts";
import {
  openSandbox,
  type SandboxEnv,
  type SandboxExports,
} from "./sandbox-open.ts";
import {
  loadPluginCode,
  sha256Hex,
  type PluginEntryStub,
  type SandboxDeps,
} from "./sandbox.ts";

/** A test run's outcome, for the admin editor. */
export interface TestRun {
  summary: PluginSummary | null;
  listing: PluginCallResult | null;
  meeting: PluginCallResult | null;
}

/**
 * What the web app's admin pages ask of plugin code, over a service binding.
 * Nothing here writes to the database.
 */
export class PluginService extends WorkerEntrypoint<SandboxEnv> {
  /**
   * The sandbox dependencies, which need the Worker Loader.
   * @returns The dependencies.
   */
  #deps(): SandboxDeps {
    const deps = openSandbox(
      this.env,
      this.ctx.exports as unknown as SandboxExports,
    );
    if (!deps) throw new Error("plugin sandboxes are off in this Worker");
    return deps;
  }

  /**
   * Opens the sandbox for a plugin's current code.
   * @param pluginId The plugin.
   * @returns The sandbox.
   */
  async #entry(pluginId: string): Promise<PluginEntryStub> {
    const deps = this.#deps();
    const code = await loadPluginCode(deps, pluginId);
    if (!code) throw new Error(`no code for plugin "${pluginId}"`);
    return deps.open(code);
  }

  /**
   * Reads what some unsaved code declares, checking it loads.
   * @param code The module's source.
   * @returns Its ID, version and settings schema.
   */
  async describeCode(code: string): Promise<PluginSummary> {
    const entry = this.#deps().open({
      pluginId: "draft",
      code,
      sha256: await sha256Hex(code),
      origin: "editor",
    });
    return await entry.describe();
  }

  /**
   * Describes a plugin's current code.
   * @param pluginId The plugin.
   * @returns Its ID, version and settings schema.
   */
  async describe(pluginId: string): Promise<PluginSummary> {
    return await (await this.#entry(pluginId)).describe();
  }

  /**
   * Checks settings against a plugin's current code.
   * @param pluginId The plugin.
   * @param config The settings.
   * @returns The check.
   */
  async checkConfig(pluginId: string, config: unknown): Promise<ConfigCheck> {
    return await (await this.#entry(pluginId)).check(config);
  }

  /**
   * Runs code against a source's settings without storing anything: lists
   * meetings in the range and reads the first.
   * @param code The module's source (a draft or a saved version).
   * @param config The settings.
   * @param range The dates to list.
   * @param now The clock, ISO 8601.
   * @returns What each step returned.
   */
  async testRun(
    code: string,
    config: unknown,
    range: DateRange,
    now: string,
  ): Promise<TestRun> {
    const deps = this.#deps();
    const entry = deps.open({
      pluginId: "draft",
      code,
      sha256: await sha256Hex(code),
      origin: "editor",
    });
    const run: TestRun = {
      summary: await entry.describe(),
      listing: null,
      meeting: null,
    };
    const cache = deps.rpcCache(memoryCache());
    run.listing = await entry.call(
      { method: "listMeetings", config, range },
      now,
      cache,
    );
    const value = run.listing.ok
      ? (run.listing.value as { meetings?: { ref?: unknown }[] })
      : null;
    const ref = value?.meetings?.[0]?.ref;
    if (typeof ref === "string") {
      run.meeting = await entry.call(
        { method: "getMeeting", config, ref },
        now,
        cache,
      );
    }
    return run;
  }

  /**
   * Finds the plugins that recognize a URL, with the settings each proposes.
   * @param url What the admin pasted.
   * @returns One entry per plugin that recognized it.
   */
  async detect(
    url: string,
  ): Promise<{ pluginId: string; config: Record<string, unknown> }[]> {
    const db: Db = createDb(this.env.DB);
    const saved = await db
      .selectFrom("plugin_version")
      .select("plugin_id")
      .where("status", "=", "active")
      .execute();
    const ids = [
      ...new Set([...Object.keys(bundles), ...saved.map((s) => s.plugin_id)]),
    ].filter((id) => id !== "example");
    const found: { pluginId: string; config: Record<string, unknown> }[] = [];
    for (const pluginId of ids) {
      // oxlint-disable-next-line no-await-in-loop -- a handful of plugins, each a quick sandbox call
      const entry = await this.#entry(pluginId);
      // oxlint-disable-next-line no-await-in-loop -- as above
      const result = await entry.call(
        { method: "detect", url },
        new Date().toISOString(),
        this.#deps().rpcCache(memoryCache()),
      );
      if (result.ok && result.value) {
        found.push({
          pluginId,
          config: result.value as Record<string, unknown>,
        });
      }
    }
    return found;
  }

  /**
   * The platform's bodies, and the tenant, for settings an admin entered.
   * @param pluginId The plugin.
   * @param config The settings.
   * @returns Its bodies and tenant, or the error.
   */
  async listBodies(
    pluginId: string,
    config: unknown,
  ): Promise<
    | { ok: true; tenant: string; bodies: BodyListing[] }
    | { ok: false; error: string; issues?: string[] }
  > {
    const entry = await this.#entry(pluginId);
    const now = new Date().toISOString();
    const cache = this.#deps().rpcCache(memoryCache());
    const tenant = await entry.call({ method: "tenant", config }, now, cache);
    if (!tenant.ok) return tenant;
    const bodies = await entry.call(
      { method: "listBodies", config },
      now,
      cache,
    );
    if (!bodies.ok) return bodies;
    return {
      ok: true,
      tenant: String(tenant.value),
      bodies: bodies.value as BodyListing[],
    };
  }
}
