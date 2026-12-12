/**
 * Test harness: an in-memory D1 with every migration, an in-memory blob
 * store, and an example-plugin source mapped to the Happy Valley bodies,
 * fed from the example plugin's saved December 2026 responses.
 */
import { join } from "node:path";

import type { D1Database } from "@cloudflare/workers-types";
import { newTypeId, type Db } from "@pma/db";
import { createTestDatabase } from "@pma/db/testing";
import examplePlugin from "@pma/source-example";
import {
  createPoliteFetch,
  type SavedResponse,
  type SourcePlugin,
} from "@pma/source-sdk";
import { loadFixture } from "@pma/source-sdk/testing";

import type { BlobStore } from "./blobs.ts";
import type { DocumentStore } from "./documents.ts";
import type { ImportDeps } from "./run.ts";

/** Happy Valley bodies the example plugin's body codes map to. */
export const BODIES = {
  council: "body_01m9nvzyrnf25txmv53yycr8b6",
  ura: "body_01m9nvzyrnf25txmvpk6b1n0gw",
  planning: "body_01m9nvzyrnf25txmvetq8zmkp0",
} as const;

/** One test's world. */
export interface Harness {
  db: Db;
  d1: D1Database;
  blobs: Map<string, string>;
  /** The documents bucket: key → bytes and content type. */
  documents: Map<string, { bytes: ArrayBuffer; contentType?: string }>;
  sourceId: string;
  /** Saved responses by URL; edit to change what the source serves. */
  responses: Map<string, SavedResponse>;
  now: string;
  /** Builds pipeline dependencies, optionally with other plugins. */
  deps: (plugins?: SourcePlugin<unknown>[]) => ImportDeps;
  dispose: () => Promise<void>;
}

/**
 * An in-memory blob store.
 * @param blobs Where values are kept.
 * @returns The store.
 */
function memoryBlobs(blobs: Map<string, string>): BlobStore {
  return {
    put(key, value) {
      blobs.set(key, value);
      return Promise.resolve(null);
    },
    get(key) {
      const value = blobs.get(key);
      return Promise.resolve(
        value === undefined ? null : { text: () => Promise.resolve(value) },
      );
    },
  };
}

/**
 * An in-memory documents bucket.
 * @param documents Where values are kept.
 * @returns The store.
 */
function memoryDocuments(documents: Harness["documents"]): DocumentStore {
  return {
    head(key) {
      return Promise.resolve(documents.has(key) ? {} : null);
    },
    put(key, value, options) {
      const bytes =
        typeof value === "string"
          ? new TextEncoder().encode(value).buffer
          : value;
      const contentType = options?.httpMetadata?.contentType;
      documents.set(key, contentType ? { bytes, contentType } : { bytes });
      return Promise.resolve(null);
    },
  };
}

/**
 * A fetch that serves saved responses by exact URL.
 * @param responses Saved responses.
 * @returns The fetch.
 */
function servingFetch(responses: Map<string, SavedResponse>): typeof fetch {
  return (input) => {
    const saved = responses.get(String(input));
    if (!saved) return Promise.resolve(new Response("", { status: 404 }));
    return Promise.resolve(
      new Response(saved.body, {
        status: saved.status ?? 200,
        headers: { "content-type": saved.mediaType },
      }),
    );
  };
}

/**
 * Maps the example plugin's body codes to the Happy Valley bodies.
 * @param db The database.
 * @param sourceId The example source.
 */
async function mapBodies(db: Db, sourceId: string): Promise<void> {
  await db
    .insertInto("source_body")
    .values(
      Object.entries(BODIES).map(([value, bodyId]) => ({
        source_id: sourceId,
        scheme: "example:body",
        value,
        body_id: bodyId,
      })),
    )
    .execute();
}

/**
 * Sets up a database with an example source.
 * @returns The harness.
 */
export async function createHarness(): Promise<Harness> {
  const fixture = await loadFixture(
    join(
      import.meta.dirname,
      "../../../plugins/source-example/fixtures/december-2026",
    ),
  );
  const { d1, db, dispose } = await createTestDatabase();
  const sourceId = newTypeId("source");
  await db
    .insertInto("source")
    .values({
      id: sourceId,
      plugin_id: examplePlugin.id,
      name: "Example city",
      config: JSON.stringify(fixture.config),
    })
    .execute();
  await mapBodies(db, sourceId);
  const blobs = new Map<string, string>();
  const documents: Harness["documents"] = new Map();
  const responses = new Map(fixture.responses);
  const now = fixture.now;
  return {
    db,
    d1,
    blobs,
    documents,
    sourceId,
    responses,
    now,
    deps: (plugins = [examplePlugin as SourcePlugin<unknown>]) => ({
      db,
      d1,
      blobs: memoryBlobs(blobs),
      documents: memoryDocuments(documents),
      plugins: new Map(plugins.map((p) => [p.id, p])),
      fetch: createPoliteFetch({
        fetch: servingFetch(responses),
        minIntervalMs: 0,
        retries: 0,
      }),
      now: () => new Date(now),
    }),
    dispose,
  };
}

/**
 * Changes one saved JSON response.
 * @param harness The harness.
 * @param url The response's URL.
 * @param edit Changes the parsed body in place.
 */
export function editResponse(
  harness: Harness,
  url: string,
  edit: (body: Record<string, unknown>) => void,
): void {
  const saved = harness.responses.get(url);
  if (!saved) throw new Error(`no saved response for ${url}`);
  const body = JSON.parse(saved.body) as Record<string, unknown>;
  edit(body);
  harness.responses.set(url, {
    mediaType: saved.mediaType,
    body: JSON.stringify(body),
  });
}

/**
 * Makes the source serve a document.
 * @param harness The harness.
 * @param url Where it's published.
 * @param body Its content.
 * @param mediaType Its type.
 */
export function serveDocument(
  harness: Harness,
  url: string,
  body: string,
  mediaType = "application/pdf",
): void {
  harness.responses.set(url, { mediaType, body });
}

/** The range the fixture covers. */
export const DECEMBER = { from: "2026-12-01", to: "2026-12-31" } as const;
