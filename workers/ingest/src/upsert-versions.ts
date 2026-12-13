/**
 * Plans an artifact's next version (ADR 0004) and caches its document (#21).
 * Documents are downloaded and hashed, so a file changed at the same URL,
 * such as draft minutes replaced by approved ones, becomes a new version.
 */
import { newTypeId, versionDiffers, type MinutesStage } from "@pma/db";
import type { Artifact } from "@pma/source-sdk";

import type { CachedDocument } from "./documents.ts";
import type { PlanContext, Statements } from "./plan.ts";

/** An artifact's latest stored version. */
export interface LatestVersion {
  id: string;
  source_url: string;
  content_hash: string | null;
  r2_key: string | null;
  stage: MinutesStage | null;
}

/** What's stored about the artifact, if it was imported before. */
export interface StoredState {
  latest: LatestVersion | undefined;
  /** When its document was last downloaded. */
  content_checked_at: string | null;
}

/** An unchanged document is downloaded again after this long. */
export const RECHECK_MS = 3 * 86_400_000;

/**
 * Whether the artifact is a document to keep a copy of: never a recording
 * (the app preserves no video or audio), and either published at its own URL
 * or read through a page the cache knows (a Zoom share page's transcript).
 * @param artifact The plugin's artifact.
 * @returns True for agendas, packets, minutes, attachments and transcripts.
 */
export function isCachedDocument(artifact: Artifact): boolean {
  if (artifact.type === "video" || artifact.type === "audio") return false;
  const via = artifact.extras?.via;
  return via === undefined || via === "zoom-share-page";
}

/**
 * Whether to download the document this run.
 * @param ctx The plan context.
 * @param stored What's stored.
 * @param artifact The plugin's artifact.
 * @returns True when it's new, moved, has no copy yet, or is due a recheck.
 */
function due(
  ctx: PlanContext,
  stored: StoredState | undefined,
  artifact: Artifact,
): boolean {
  const latest = stored?.latest;
  const checkedAt = stored?.content_checked_at ?? null;
  if (!latest || latest.r2_key === null || checkedAt === null) return true;
  if (latest.source_url !== artifact.url) return true;
  if (latest.stage !== (artifact.stage ?? null)) return true;
  return Date.parse(ctx.now) - Date.parse(checkedAt) >= RECHECK_MS;
}

/**
 * Gets the artifact's content into the cache, from the plugin or the web.
 * @param ctx The plan context.
 * @param stored What's stored.
 * @param artifact The plugin's artifact.
 * @returns The cached copy, if there is one this run.
 */
async function cache(
  ctx: PlanContext,
  stored: StoredState | undefined,
  artifact: Artifact,
): Promise<CachedDocument | null> {
  const { documents } = ctx;
  if (artifact.inline) {
    return await documents.storeText(
      artifact.inline.text,
      artifact.inline.mediaType,
    );
  }
  if (!documents.canDownload || !isCachedDocument(artifact)) return null;
  if (!due(ctx, stored, artifact)) return null;
  const via = artifact.extras?.via;
  return await documents.download(artifact.url, {
    expected: artifact.mediaType,
    via: typeof via === "string" ? via : undefined,
    // Expiring links (Zoom recordings) with no copy yet can't wait.
    urgent: artifact.extras?.expires === true && !stored?.latest?.r2_key,
  });
}

/**
 * Records that the document was downloaded, or where an unchanged version's
 * copy now lives.
 * @param ctx The plan context.
 * @param ids The artifact and its latest version.
 * @param ids.artifactId The artifact.
 * @param ids.latest Its latest version, if unchanged.
 * @param copy What was cached this run.
 * @param statements Where writes go.
 */
function noteCopy(
  ctx: PlanContext,
  ids: { artifactId: string; latest: LatestVersion | undefined },
  copy: CachedDocument,
  statements: Statements,
): void {
  statements.push(
    ctx.db
      .updateTable("artifact")
      .set({ content_checked_at: ctx.now })
      .where("id", "=", ids.artifactId)
      .compile(),
  );
  if (ids.latest && ids.latest.r2_key !== copy.r2Key) {
    // Same bytes; only where the copy lives is new.
    statements.push(
      ctx.db
        .updateTable("artifact_version")
        .set({ r2_key: copy.r2Key })
        .where("id", "=", ids.latest.id)
        .compile(),
    );
  }
}

/**
 * Adds a version when the artifact changed, and records where its cached copy
 * is. A version gets a new row when its URL, stage or content hash changed, or
 * when the first copy of a version recorded without one arrives (versions'
 * hashes can't be filled in later).
 * @param ctx The plan context.
 * @param artifactId The artifact.
 * @param stored What's stored about it, if it was imported before.
 * @param artifact The plugin's artifact.
 * @param statements Where writes go.
 * @returns Whether a version was added.
 */
export async function planVersion(
  ctx: PlanContext,
  artifactId: string,
  stored: StoredState | undefined,
  artifact: Artifact,
  statements: Statements,
): Promise<boolean> {
  const copy = await cache(ctx, stored, artifact);
  const latest = stored?.latest;
  const contentHash = copy?.hash ?? null;
  const stage = artifact.stage ?? null;
  const next = { sourceUrl: artifact.url, contentHash, stage };
  const firstCopy = copy !== null && latest?.content_hash === null;
  const unchanged = latest && !versionDiffers(latest, next) && !firstCopy;
  if (copy) {
    const same = unchanged ? latest : undefined;
    noteCopy(ctx, { artifactId, latest: same }, copy, statements);
  }
  if (unchanged) return false;
  statements.push(
    ctx.db
      .insertInto("artifact_version")
      .values({
        id: newTypeId("artifact_version"),
        artifact_id: artifactId,
        source_url: artifact.url,
        retrieved_at: ctx.now,
        media_type: copy?.mediaType ?? artifact.mediaType ?? null,
        byte_size: copy?.byteSize ?? null,
        content_hash: contentHash,
        r2_key: copy?.r2Key ?? null,
        stage,
      })
      .compile(),
  );
  return true;
}
