/**
 * Reads for the document cache (#21): where a version's cached copy is, and
 * how much the cache holds.
 */
import type { Db } from "./index.ts";
import { parseTypeId } from "./typeid.ts";

/** A version's cached copy. */
export interface CachedCopy {
  /** Key in the documents bucket. */
  r2Key: string;
  mediaType: string | null;
  byteSize: number | null;
  contentHash: string | null;
}

/**
 * Finds the cached copy of one artifact version.
 * @param db The database.
 * @param versionId An artifact version TypeID, such as from a URL.
 * @returns The copy, or `undefined` if the ID is malformed or has no copy.
 */
export async function getCachedCopy(
  db: Db,
  versionId: string,
): Promise<CachedCopy | undefined> {
  if (!parseTypeId(versionId, "artifact_version")) return undefined;
  const row = await db
    .selectFrom("artifact_version")
    .select([
      "r2_key as r2Key",
      "media_type as mediaType",
      "byte_size as byteSize",
      "content_hash as contentHash",
    ])
    .where("id", "=", versionId)
    .where("r2_key", "is not", null)
    .executeTakeFirst();
  if (!row?.r2Key) return undefined;
  return Object.assign(row, { r2Key: row.r2Key });
}

/** How much the document cache holds, to check against the R2 budget. */
export interface DocumentStorage {
  /** Distinct copies in R2. */
  documents: number;
  bytes: number;
  /** What imports since `since` added. */
  recent: { documents: number; bytes: number };
}

/**
 * Totals the document cache.
 * @param db The database.
 * @param since UTC ISO 8601: count imports from here as recent growth.
 * @returns The totals.
 */
export async function getDocumentStorage(
  db: Db,
  since: string,
): Promise<DocumentStorage> {
  const [total, recent] = await Promise.all([
    db
      .selectFrom((eb) =>
        eb
          .selectFrom("artifact_version")
          .select((e) => ["r2_key", e.fn.max("byte_size").as("size")])
          .where("r2_key", "is not", null)
          .groupBy("r2_key")
          .as("copy"),
      )
      .select((eb) => [
        eb.fn.countAll<number>().as("documents"),
        eb.fn.coalesce(eb.fn.sum<number>("size"), eb.lit(0)).as("bytes"),
      ])
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("import_run")
      .select((eb) => [
        eb.fn
          .coalesce(eb.fn.sum<number>("documents_stored"), eb.lit(0))
          .as("documents"),
        eb.fn
          .coalesce(eb.fn.sum<number>("bytes_stored"), eb.lit(0))
          .as("bytes"),
      ])
      .where("started_at", ">=", since)
      .executeTakeFirstOrThrow(),
  ]);
  return {
    documents: Number(total.documents),
    bytes: Number(total.bytes),
    recent: {
      documents: Number(recent.documents),
      bytes: Number(recent.bytes),
    },
  };
}
