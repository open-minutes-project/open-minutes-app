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
    !versionDiffers(latest, {
      sourceUrl: retrieval.sourceUrl,
      contentHash,
      stage,
    })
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

/**
 * Whether a retrieval needs a new version. It does when the URL or minutes
 * stage changed, or when both sides have a content hash and they differ. A
 * retrieval without a hash (the bytes weren't read) never counts as changed
 * content.
 * @param latest The artifact's current version.
 * @param latest.source_url Its URL.
 * @param latest.content_hash Its hash, if known.
 * @param latest.stage Its minutes stage, if any.
 * @param next What was just retrieved.
 * @param next.sourceUrl The URL it was read from.
 * @param next.contentHash Its hash, if the bytes were read.
 * @param next.stage Its minutes stage, if any.
 * @returns True when a new version should be recorded.
 */
export function versionDiffers(
  latest: {
    source_url: string;
    content_hash: string | null;
    stage: MinutesStage | null;
  },
  next: {
    sourceUrl: string;
    contentHash: string | null;
    stage: MinutesStage | null;
  },
): boolean {
  if (latest.source_url !== next.sourceUrl || latest.stage !== next.stage) {
    return true;
  }
  return (
    next.contentHash !== null &&
    latest.content_hash !== null &&
    next.contentHash !== latest.content_hash
  );
}
