/**
 * Until deploys move to `cf` (issue #107), each Worker is described twice: in
 * the `wrangler.jsonc` deploys read and in the `cloudflare.config.ts` `cf`
 * reads. This keeps the two in step.
 */
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import ingest from "../../workers/ingest/cloudflare.config.ts";
import web from "../../workers/web/cloudflare.config.ts";
import { ingestDir, readConfig, webDir } from "./wrangler.ts";

type Settings = Record<string, unknown>;
type Named = Record<string, string>;

/** Settings that aren't part of the Worker: editor help and build inputs. */
const notDeployed = new Set(["$schema", "main"]);

/** How each kind of binding in `wrangler.jsonc` reads in `cf`'s config. */
const bindingKinds: Record<string, (b: Named) => [string, Settings]> = {
  d1_databases: (b) => [
    b.binding!,
    { type: "d1", name: b.database_name, id: b.preview_database_id },
  ],
  r2_buckets: (b) => [b.binding!, { type: "r2", name: b.bucket_name }],
  send_email: (b) => [b.name!, { type: "send-email" }],
  worker_loaders: (b) => [b.binding!, { type: "worker-loader" }],
  services: (b) => [
    b.binding!,
    { type: "worker", worker: b.service, exportName: b.entrypoint },
  ],
};

/**
 * Renames a setting's keys the way `cf` does.
 * @param value A setting, such as `{ cpu_ms: 1 }`.
 * @returns It with camel-case keys, such as `{ cpuMs: 1 }`.
 */
function camelCase(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key.replaceAll(/_(\w)/gu, (_, letter: string) => letter.toUpperCase()),
      camelCase(inner),
    ]),
  );
}

/** Settings that need more than new names, by their key in `wrangler.jsonc`. */
const converters: Record<string, (value: never, worker: string) => Settings> = {
  assets: ({ binding }: Named) => ({ env: { [binding!]: { type: "assets" } } }),
  ai: ({ binding }: Named) => ({ env: { [binding!]: { type: "ai" } } }),
  routes: (routes: { pattern: string; custom_domain: boolean }[]) => {
    expect(routes.every((route) => route.custom_domain)).toBe(true);
    return { domains: routes.map((route) => route.pattern) };
  },
  triggers: ({ crons }: { crons: string[] }) => ({
    triggers: crons.map((schedule) => ({ type: "scheduled", schedule })),
  }),
  vars: (vars: Named) => ({
    env: Object.fromEntries(
      Object.entries(vars).map(([name, value]) => [
        name,
        { type: "text", value },
      ]),
    ),
  }),
  queues: (queues: { producers?: Named[]; consumers?: Settings[] }) => ({
    env: Object.fromEntries(
      (queues.producers ?? []).map((p) => [
        p.binding,
        { type: "queue", name: p.queue },
      ]),
    ),
    triggers: (queues.consumers ?? []).map(({ queue, ...limits }) =>
      Object.assign(camelCase(limits) as Settings, {
        type: "queue",
        name: queue,
      }),
    ),
  }),
  workflows: (workflows: Named[], worker) => ({
    env: Object.fromEntries(
      workflows.map((w) => [
        w.binding,
        { type: "workflow", name: w.name, worker, exportName: w.class_name },
      ]),
    ),
    exports: Object.fromEntries(
      workflows.map((w) => [w.class_name, { type: "workflow", name: w.name }]),
    ),
  }),
};

/**
 * Converts one setting. One this file doesn't know about keeps its value under
 * its new name, so it still has to be in `cloudflare.config.ts`.
 * @param key Its key in `wrangler.jsonc`.
 * @param value Its value.
 * @param worker The Worker's name.
 * @returns The settings it stands for in `cloudflare.config.ts`.
 */
function convert(key: string, value: unknown, worker: string): Settings {
  const binding = bindingKinds[key];
  if (binding) {
    return {
      env: Object.fromEntries((value as Named[]).map((b) => binding(b))),
    };
  }
  const converter = converters[key];
  if (converter) return converter(value as never, worker);
  return camelCase({ [key]: value }) as Settings;
}

/**
 * Works out what a Worker's `cloudflare.config.ts` should say.
 * @param dir The directory of its `wrangler.jsonc`.
 * @returns The same settings as `cf` writes them.
 */
function expectedWorker(dir: string): Settings {
  const config = readConfig(dir);
  const parts = Object.entries(config)
    .filter(([key]) => !notDeployed.has(key))
    .map(([key, value]) => convert(key, value, String(config.name)));
  const all = (key: string): Settings[] =>
    parts.flatMap((part) => (part[key] ?? []) as Settings[]);
  const { triggers: _, ...rest } = Object.assign({}, ...parts) as Settings;
  const triggers = all("triggers");
  return {
    ...rest,
    env: Object.assign({}, ...all("env")),
    ...(triggers.length > 0 ? { triggers } : {}),
  };
}

/**
 * Reads the Worker from a `cloudflare.config.ts`, apart from its entrypoint.
 * @param config The file's default export.
 * @returns Its settings.
 */
function actualWorker(config: unknown): Settings {
  const { entrypoint: _, ...worker } = (config as { worker: Settings }).worker;
  return worker;
}

describe("cloudflare.config.ts", () => {
  it("describes the web app's Worker as wrangler.jsonc does", () => {
    expect(actualWorker(web)).toEqual(expectedWorker(webDir));
  });

  it("describes the ingest Worker as wrangler.jsonc does", () => {
    expect(actualWorker(ingest)).toEqual(expectedWorker(ingestDir));
  });

  it("bundles the files wrangler.jsonc names", () => {
    const main = String(readConfig(webDir).main);
    expect(join("../../apps/web", main)).toBe(
      (web as { worker: { entrypoint: string } }).worker.entrypoint,
    );
    expect((ingest as { worker: Settings }).worker.entrypoint).toBe(
      readConfig(ingestDir).main,
    );
  });
});
