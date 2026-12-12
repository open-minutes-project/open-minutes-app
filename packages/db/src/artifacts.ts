/**
 * Artifact versions (ADR 0004): every retrieval that differs adds a version,
 * and versions are never overwritten.
 */
import type { Db } from "./index.ts";
import type { MinutesStage } from "./schema.ts";
import { newTypeId } from "./typeid.ts";

export interface Retrieval {
  artifactId: string;
  sourceUrl: string;
  /** UTC ISO 8601. */
  retrievedAt: string;
  mediaType?: string | null;
  byteSize?: number | null;
  /** SHA-256, lowercase hex; omit for video. */
  contentHash?: string | null;
  /** Minutes only. */
  stage?: MinutesStage | null;
}

/**
 * Records one retrieval of an artifact. Adds a version when the URL, content
 * hash or minutes stage differs from the latest version; otherwise keeps the
 * latest one.
 * @param db The database.
 * @param retrieval What was fetched, and when.
 * @returns The version that now describes the artifact, and whether it's new.
 */
export async function recordArtifactVersion(
  db: Db,
  retrieval: Retrieval,
): Promise<{ id: string; created: boolean }> {
  const artifact = await db
    .selectFrom("artifact")
    .select("type")
    .where("id", "=", retrieval.artifactId)
    .executeTakeFirstOrThrow();
  const stage = retrieval.stage ?? null;
  if (stage && artifact.type !== "minutes") {
    throw new Error("Only minutes have a draft or approved stage");
  }
  const contentHash = retrieval.contentHash ?? null;
  const latest = await db
    .selectFrom("artifact_version")
    .select(["id", "source_url", "content_hash", "stage"])
    .where("artifact_id", "=", retrieval.artifactId)
    .orderBy("retrieved_at", "desc")
    .orderBy("created_at", "desc")
    .executeTakeFirst();
  if (
    latest &&
    latest.source_url === retrieval.sourceUrl &&
    latest.content_hash === contentHash &&
    latest.stage === stage
  ) {
    return { id: latest.id, created: false };
  }
  const id = newTypeId("artifact_version");
  await db
    .insertInto("artifact_version")
    .values({
      id,
      artifact_id: retrieval.artifactId,
      source_url: retrieval.sourceUrl,
      retrieved_at: retrieval.retrievedAt,
      media_type: retrieval.mediaType ?? null,
      byte_size: retrieval.byteSize ?? null,
      content_hash: contentHash,
      stage,
    })
    .execute();
  return { id, created: true };
}
