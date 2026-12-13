import { newTypeId } from "@pma/db";
import examplePlugin from "@pma/source-example";
import {
  callPlugin,
  checkPluginConfig,
  describePlugin,
  type SourcePlugin,
} from "@pma/source-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runImport } from "./run.ts";
import {
  loadPluginCode,
  sha256Hex,
  type PluginCode,
  type PluginEntryStub,
  type SandboxDeps,
} from "./sandbox.ts";
import { createHarness, DECEMBER, type Harness } from "./test-harness.ts";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

afterEach(async () => {
  await h.dispose();
});

const example = examplePlugin as SourcePlugin<unknown>;

/**
 * A stand-in for a Dynamic Worker: runs the protocol in-process, as the
 * sandbox's entry module would.
 * @param plugin The plugin "loaded" in it.
 * @param fetch Its network.
 * @returns The sandbox stub.
 */
function fakeSandbox(
  plugin: SourcePlugin<unknown>,
  fetch: typeof globalThis.fetch,
): PluginEntryStub {
  return {
    describe: () => Promise.resolve(describePlugin(plugin)),
    check: (config) => Promise.resolve(checkPluginConfig(plugin, config)),
    call: async (request, now, cache) =>
      await callPlugin(plugin, request, { fetch, cache, now }),
  };
}

/**
 * Pipeline dependencies that run the example plugin only in a sandbox.
 * @param opened Records the code each sandbox was opened with.
 * @returns The dependencies.
 */
function sandboxedDeps(opened: PluginCode[] = []) {
  const base = h.deps([]);
  const fetch = base.fetch as typeof globalThis.fetch;
  const sandbox: SandboxDeps = {
    db: h.db,
    bundles: { example: "export default {}" },
    rpcCache: (cache) => cache,
    open: (code) => {
      opened.push(code);
      return fakeSandbox(example, fetch);
    },
  };
  return { ...base, sandbox };
}

describe("sandboxed plugins", () => {
  it("import through the sandbox protocol like bundled ones", async () => {
    const opened: PluginCode[] = [];
    const summary = await runImport(sandboxedDeps(opened), {
      sourceId: h.sourceId,
      trigger: "manual",
      range: DECEMBER,
    });
    expect(summary).toMatchObject({
      status: "succeeded",
      meetingsCreated: 5,
      errors: [],
    });
    expect(opened[0]?.origin).toBe("repository");
    const run = await h.db
      .selectFrom("import_run")
      .select("plugin_version")
      .executeTakeFirstOrThrow();
    expect(run.plugin_version).toBe(example.version);
  });
});

describe("plugin code", () => {
  it("is the active version saved in the editor before the bundle", async () => {
    const code = "export default { id: 'example' }";
    await h.db
      .insertInto("plugin_version")
      .values({
        id: newTypeId("plugin_version"),
        plugin_id: "example",
        version: "9.0.0",
        code,
        sha256: await sha256Hex(code),
        status: "active",
      })
      .execute();
    const found = await loadPluginCode(
      { db: h.db, bundles: { example: "bundle" } },
      "example",
    );
    expect(found).toMatchObject({ code, origin: "editor" });
  });

  it("fails the run when it doesn't exist", async () => {
    const deps = sandboxedDeps();
    deps.sandbox.bundles = {};
    const summary = await runImport(deps, {
      sourceId: h.sourceId,
      trigger: "manual",
      range: DECEMBER,
    });
    expect(summary.status).toBe("failed");
    expect(summary.errors[0]?.message).toContain(
      'no code for plugin "example"',
    );
  });
});
