/**
 * Plans an artifact's next version (ADR 0004). Documents are downloaded and
 * hashed, never kept, so a file changed at the same URL, such as draft
 * minutes replaced by approved ones, becomes a new version. A transcript's
 * text is parsed into its lines.
 */
import { newTypeId, versionDiffers, type MinutesStage } from "@pma/db";
import type { Artifact } from "@pma/source-sdk";

import { parseCaptionFile } from "./caption-files.ts";
import type { Fingerprint } from "./documents.ts";
import type { Official } from "./officials.ts";
import type { PlanContext, Statements } from "./plan.ts";

/** An artifact's latest stored version. */
export interface LatestVersion {
  id: string;
  source_url: string;
  content_hash: string | null;
  stage: MinutesStage | null;
}

/** What's stored about the artifact, if it was imported before. */
export interface StoredState {
  latest: LatestVersion | undefined;
  /** When its document was last downloaded. */
  content_checked_at: string | null;
  /** Whether its lines are parsed (transcripts). */
  has_lines: boolean;
}

/** The most people kept from one document. */
const MOST_OFFICIALS = 60;

/** An unchanged document is downloaded again after this long. */
export const RECHECK_MS = 3 * 86_400_000;

/**
 * Whether the artifact is a document to fingerprint: never a recording
 * (the app downloads no video or audio), and either published at its own URL
 * or read through a page the checker knows (a Zoom share page's transcript).
 * @param artifact The plugin's artifact.
 * @returns True for agendas, packets, minutes, attachments and transcripts.
 */
function isDocument(artifact: Artifact): boolean {
  if (artifact.type === "video" || artifact.type === "audio") return false;
  const via = artifact.extras?.via;
  return via === undefined || via === "zoom-share-page";
}

/**
 * Whether to download the document this run.
 * @param ctx The plan context.
 * @param stored What's stored.
 * @param artifact The plugin's artifact.
 * @returns True when it's new, moved, unread, a transcript without its
 *   lines, or due a recheck.
 */
function due(
  ctx: PlanContext,
  stored: StoredState | undefined,
  artifact: Artifact,
): boolean {
  const latest = stored?.latest;
  const checkedAt = stored?.content_checked_at ?? null;
  if (!latest || latest.content_hash === null || checkedAt === null) {
    return true;
  }
  if (artifact.type === "transcript" && !stored?.has_lines) return true;
  if (latest.source_url !== artifact.url) return true;
  if (latest.stage !== (artifact.stage ?? null)) return true;
  return Date.parse(ctx.now) - Date.parse(checkedAt) >= RECHECK_MS;
}

/**
 * Fingerprints the artifact's content, from the plugin or the web.
 * @param ctx The plan context.
 * @param stored What's stored.
 * @param artifact The plugin's artifact.
 * @returns The fingerprint, if the content was read this run.
 */
async function check(
  ctx: PlanContext,
  stored: StoredState | undefined,
  artifact: Artifact,
): Promise<Fingerprint | null> {
  const { documents } = ctx;
  const listOfficials =
    artifact.type === "agenda" || artifact.type === "minutes";
  if (artifact.inline) {
    return await documents.fingerprintText(
      artifact.inline.text,
      artifact.inline.mediaType,
      { listOfficials },
    );
  }
  if (!documents.canDownload || !isDocument(artifact)) return null;
  if (!due(ctx, stored, artifact)) return null;
  const via = artifact.extras?.via;
  return await documents.download(artifact.url, {
    expected: artifact.mediaType,
    via: typeof via === "string" ? via : undefined,
    // Expiring links (Zoom recordings) not yet read can't wait.
    urgent: artifact.extras?.expires === true && !stored?.has_lines,
    keepText: artifact.type === "transcript",
    listOfficials,
  });
}

/**
 * Records that the document was read.
 * @param ctx The plan context.
 * @param artifactId The artifact.
 * @param statements Where writes go.
 */
function noteChecked(
  ctx: PlanContext,
  artifactId: string,
  statements: Statements,
): void {
  statements.push(
    ctx.db
      .updateTable("artifact")
      .set({ content_checked_at: ctx.now })
      .where("id", "=", artifactId)
      .compile(),
  );
}

/**
 * Stores who a document names, replacing what an earlier reading found.
 * @param ctx The plan context.
 * @param artifactId The agenda or minutes.
 * @param officials Who it names with a title.
 * @param statements Where writes go.
 */
function noteOfficials(
  ctx: PlanContext,
  artifactId: string,
  officials: Official[],
  statements: Statements,
): void {
  statements.push(
    ctx.db
      .deleteFrom("document_official")
      .where("artifact_id", "=", artifactId)
      .compile(),
  );
  // One row each keeps every statement under D1's limit on parameters.
  for (const { name, title, presided } of officials.slice(0, MOST_OFFICIALS)) {
    statements.push(
      ctx.db
        .insertInto("document_official")
        .values({
          artifact_id: artifactId,
          name,
          title,
          presided: presided ? 1 : 0,
        })
        .compile(),
    );
  }
}

/**
 * Stores a transcript's lines from the version they were read from. Triggers
 * put the text in the search index.
 * @param ctx The plan context.
 * @param ids The artifact and the version.
 * @param ids.artifactId The transcript artifact.
 * @param ids.versionId The version the text belongs to.
 * @param text The caption file's text.
 * @param statements Where writes go.
 */
function noteLines(
  ctx: PlanContext,
  ids: { artifactId: string; versionId: string },
  text: string,
  statements: Statements,
): void {
  const lines = parseCaptionFile(text);
  if (lines.length === 0) return;
  const segments = JSON.stringify(lines.map((l) => [l.start, l.text]));
  statements.push(
    ctx.db
      .insertInto("transcript")
      .values({
        artifact_id: ids.artifactId,
        artifact_version_id: ids.versionId,
        segments,
      })
      .onConflict((oc) =>
        oc.column("artifact_id").doUpdateSet({
          artifact_version_id: ids.versionId,
          segments,
          updated_at: ctx.now,
        }),
      )
      .compile(),
  );
}

/**
 * Adds a version when the artifact changed, and parses a transcript's lines.
 * A version gets a new row when its URL, stage or content hash changed, or
 * when the first fingerprint of a version recorded without one arrives
 * (versions' hashes can't be filled in later).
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
  const read = await check(ctx, stored, artifact);
  const latest = stored?.latest;
  const contentHash = read?.hash ?? null;
  const stage = artifact.stage ?? null;
  const next = { sourceUrl: artifact.url, contentHash, stage };
  const firstRead = read !== null && latest?.content_hash === null;
  const unchanged = latest && !versionDiffers(latest, next) && !firstRead;
  if (read) noteChecked(ctx, artifactId, statements);
  const versionId = unchanged ? latest.id : newTypeId("artifact_version");
  if (!unchanged) {
    statements.push(
      ctx.db
        .insertInto("artifact_version")
        .values({
          id: versionId,
          artifact_id: artifactId,
          source_url: artifact.url,
          retrieved_at: ctx.now,
          media_type: read?.mediaType ?? artifact.mediaType ?? null,
          byte_size: read?.byteSize ?? null,
          content_hash: contentHash,
          stage,
        })
        .compile(),
    );
  }
  if (typeof read?.text === "string" && artifact.type === "transcript") {
    noteLines(ctx, { artifactId, versionId }, read.text, statements);
  }
  if (read?.officials) {
    noteOfficials(ctx, artifactId, read.officials, statements);
  }
  return !unchanged;
}
