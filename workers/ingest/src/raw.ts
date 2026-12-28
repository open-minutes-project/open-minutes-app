/**
 * Raw payloads: every response a plugin returns is kept untouched in R2, with
 * a row linking it to the run, so a fixed parser can re-run without fetching.
 */
import { insertChunks, newTypeId, type Db } from "@pma/db";
import { rawPayload, z, type RawPayload } from "@pma/source-sdk";

import { byteLength, sha256Hex, type BlobStore } from "./blobs.ts";

const rawList = z.array(rawPayload);

/**
 * Picks the raw payloads out of a plugin result before the rest is
 * validated, so a run whose parser is broken still keeps what it read.
 * @param result Whatever the plugin returned.
 * @returns The valid raw payloads, or none.
 */
export function salvageRaw(result: unknown): RawPayload[] {
  const raw = (result as { raw?: unknown } | null | undefined)?.raw;
  const parsed = rawList.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

/**
 * Stores raw payloads in R2 and records them.
 * @param deps The database and blob store.
 * @param deps.db The database.
 * @param deps.blobs Where bodies go.
 * @param run The run and source they belong to.
 * @param run.runId The import run.
 * @param run.sourceId The source.
 * @param run.stored Bodies this run already stored: content hash to R2 key. A
 *   page read again for every meeting is kept once.
 * @param payloads What the plugin read.
 * @param ref The meeting ref they were read for; null for a listing.
 * @returns The new raw payload IDs, in order.
 */
export async function storeRaw(
  deps: { db: Db; blobs: BlobStore },
  run: { runId: string; sourceId: string; stored: Map<string, string> },
  payloads: readonly RawPayload[],
  ref: string | null,
): Promise<string[]> {
  const rows = await Promise.all(
    payloads.map(async (p) => {
      const id = newTypeId("raw_payload");
      const hash = await sha256Hex(p.body);
      let key = run.stored.get(hash);
      if (key === undefined) {
        key = `raw/${run.sourceId}/${run.runId}/${id}`;
        await deps.blobs.put(key, p.body, {
          httpMetadata: { contentType: p.mediaType },
        });
        run.stored.set(hash, key);
      }
      return {
        id,
        import_run_id: run.runId,
        url: p.url,
        media_type: p.mediaType,
        status: p.status ?? null,
        byte_size: byteLength(p.body),
        content_hash: hash,
        r2_key: key,
        ref,
      };
    }),
  );
  // A listing can span many pages: D1 caps parameters per statement.
  for (const batch of insertChunks(rows)) {
    // oxlint-disable-next-line no-await-in-loop -- one statement per chunk, in order
    await deps.db.insertInto("raw_payload").values(batch).execute();
  }
  return rows.map((r) => r.id);
}

/**
 * Loads a run's raw payloads back from R2, to replay them.
 * @param deps The database and blob store.
 * @param deps.db The database.
 * @param deps.blobs Where bodies are.
 * @param runId The run to load.
 * @returns The payloads, as the plugin returned them.
 */
export async function loadRaw(
  deps: { db: Db; blobs: BlobStore },
  runId: string,
): Promise<RawPayload[]> {
  const rows = await deps.db
    .selectFrom("raw_payload")
    .select(["url", "media_type", "status", "r2_key"])
    .where("import_run_id", "=", runId)
    .execute();
  // Rows can share a body, which is read once.
  const keys = [...new Set(rows.map((r) => r.r2_key))];
  const bodies = new Map(
    await Promise.all(
      keys.map(async (key) => {
        const object = await deps.blobs.get(key);
        if (!object) throw new Error(`raw payload ${key} is missing from R2`);
        return [key, await object.text()] as const;
      }),
    ),
  );
  return rows.map((row) => {
    const payload: RawPayload = {
      url: row.url,
      mediaType: row.media_type,
      body: bodies.get(row.r2_key) ?? "",
    };
    if (row.status !== null) payload.status = row.status;
    return payload;
  });
}
