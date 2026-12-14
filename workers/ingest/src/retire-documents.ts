/**
 * Retires the old document cache (Hunter, 2026-12-14: keep no copies of
 * documents or media). Transcripts that were only kept as files are parsed
 * into the database first, so a Zoom transcript whose recording has expired
 * isn't lost; then every object in the bucket is deleted and versions forget
 * their keys. Runs with the hourly link checks while the bucket is still
 * bound; a later change removes the binding and the bucket.
 */
import { saveTranscript, type Db } from "@pma/db";

import { parseCaptionFile } from "./caption-files.ts";

/** The slice of the old documents bucket this needs. */
export interface RetiringBucket {
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  list(options: {
    limit: number;
    cursor?: string;
  }): Promise<{ objects: { key: string }[] }>;
  delete(keys: string[]): Promise<void>;
}

/** What one pass did. */
export interface RetireSummary {
  transcriptsSaved: number;
  /** Stored files that failed to read; nothing is deleted while any do. */
  errors: { key: string; message: string }[];
  objectsDeleted: number;
  /** True once the bucket is empty and no version names a key. */
  done: boolean;
}

/** Keys per delete call, R2's maximum. */
const DELETE_BATCH = 1000;

/** Delete calls per pass, to stay well inside a cron's time. */
const DELETE_CALLS = 20;

/**
 * Lists transcript versions whose text is only in the bucket.
 * @param db The database.
 * @returns Each artifact's latest stored version and its key.
 */
async function unparsedTranscripts(
  db: Db,
): Promise<{ artifactId: string; versionId: string; key: string }[]> {
  const rows = await db
    .selectFrom("artifact_version as v")
    .innerJoin("artifact as a", "a.id", "v.artifact_id")
    .leftJoin("transcript as t", "t.artifact_id", "a.id")
    .select(["a.id as artifactId", "v.id as versionId", "v.r2_key as key"])
    .where("a.type", "=", "transcript")
    .where("v.r2_key", "is not", null)
    .where("t.artifact_id", "is", null)
    .orderBy("v.retrieved_at")
    .execute();
  // The last row of each artifact is its latest version.
  const latest = new Map(rows.map((r) => [r.artifactId, r]));
  return [...latest.values()].map((r) => ({
    artifactId: r.artifactId,
    versionId: r.versionId,
    key: r.key ?? "",
  }));
}

/**
 * Parses the transcripts kept only as files into the database.
 * @param db The database.
 * @param bucket The old bucket.
 * @param summary Where results go.
 * @returns Nothing.
 */
async function saveStoredTranscripts(
  db: Db,
  bucket: RetiringBucket,
  summary: RetireSummary,
): Promise<void> {
  for (const row of await unparsedTranscripts(db)) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- few files, read in turn
      const object = await bucket.get(row.key);
      // Already gone: there's nothing left to save.
      if (!object) continue;
      // oxlint-disable-next-line no-await-in-loop -- as above
      const segments = parseCaptionFile(await object.text());
      if (segments.length === 0) continue;
      // oxlint-disable-next-line no-await-in-loop -- as above
      await saveTranscript(db, { ...row, segments });
      summary.transcriptsSaved += 1;
    } catch (error) {
      summary.errors.push({
        key: row.key,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/**
 * Runs one pass: saves stored transcripts, then deletes objects.
 * @param db The database.
 * @param bucket The old bucket.
 * @returns What it did.
 */
export async function retireDocuments(
  db: Db,
  bucket: RetiringBucket,
): Promise<RetireSummary> {
  const summary: RetireSummary = {
    transcriptsSaved: 0,
    errors: [],
    objectsDeleted: 0,
    done: false,
  };
  await saveStoredTranscripts(db, bucket, summary);
  if (summary.errors.length > 0) return summary;
  for (let call = 0; call < DELETE_CALLS; call += 1) {
    // oxlint-disable-next-line no-await-in-loop -- each list follows the last delete
    const { objects } = await bucket.list({ limit: DELETE_BATCH });
    if (objects.length === 0) {
      // oxlint-disable-next-line no-await-in-loop -- runs once, at the end
      await db
        .updateTable("artifact_version")
        .set({ r2_key: null })
        .where("r2_key", "is not", null)
        .execute();
      summary.done = true;
      break;
    }
    // oxlint-disable-next-line no-await-in-loop -- as above
    await bucket.delete(objects.map((o) => o.key));
    summary.objectsDeleted += objects.length;
  }
  return summary;
}
