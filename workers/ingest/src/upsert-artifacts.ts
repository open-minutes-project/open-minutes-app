/**
 * Plans a meeting's artifacts and their versions (ADR 0004). An artifact is
 * matched to a stored one by any URL it was published at, then by type, item
 * and title. A new version is added only when the URL, stage or content hash
 * changed; nothing is ever deleted.
 */
import { newTypeId, versionDiffers } from "@pma/db";
import type { Artifact, Meeting } from "@pma/source-sdk";

import { byteLength, sha256Hex } from "./blobs.ts";
import {
  changedFields,
  loadLocks,
  mapBody,
  mergeExtras,
  type PlanContext,
  type Statements,
} from "./plan.ts";

interface StoredArtifact {
  id: string;
  type: string;
  agenda_item_id: string | null;
  body_id: string | null;
  title: string | null;
  sequence: number;
  origin: string | null;
  extras: string;
  source_id: string | null;
  urls: Set<string>;
  latest:
    | {
        source_url: string;
        content_hash: string | null;
        stage: "draft" | "approved" | null;
      }
    | undefined;
}

/**
 * Loads a meeting's artifacts with every URL they were seen at and their
 * latest version.
 * @param ctx The plan context.
 * @param meetingId The meeting.
 * @returns Stored artifacts.
 */
async function loadArtifacts(
  ctx: PlanContext,
  meetingId: string,
): Promise<StoredArtifact[]> {
  const [artifacts, versions] = await Promise.all([
    ctx.db
      .selectFrom("artifact")
      .select([
        "id",
        "type",
        "agenda_item_id",
        "body_id",
        "title",
        "sequence",
        "origin",
        "extras",
        "source_id",
      ])
      .where("meeting_id", "=", meetingId)
      .execute(),
    ctx.db
      .selectFrom("artifact_version as v")
      .innerJoin("artifact as a", "a.id", "v.artifact_id")
      .select(["v.artifact_id", "v.source_url", "v.content_hash", "v.stage"])
      .where("a.meeting_id", "=", meetingId)
      .orderBy("v.retrieved_at")
      .orderBy("v.created_at")
      .execute(),
  ]);
  const byArtifact = Map.groupBy(versions, (v) => v.artifact_id);
  return artifacts.map((a) => {
    const list = byArtifact.get(a.id) ?? [];
    return Object.assign(a, {
      urls: new Set(list.map((v) => v.source_url)),
      latest: list.at(-1),
    });
  });
}

/** What planning one artifact needs besides the artifact. */
interface ArtifactPlan {
  ctx: PlanContext;
  meetingId: string;
  itemIds: ReadonlyMap<string, string>;
  stored: readonly StoredArtifact[];
  locks: Awaited<ReturnType<typeof loadLocks>>;
  used: Set<string>;
  statements: Statements;
}

/**
 * Finds the stored artifact a plugin's artifact is, by URL, then by its item,
 * title, and sequence. Each stored artifact matches at most once.
 * @param plan The shared planning state.
 * @param artifact The plugin's artifact.
 * @param fields Its resolved columns.
 * @param fields.agenda_item_id Its agenda item.
 * @param fields.title Its title.
 * @param fields.sequence Its sequence.
 * @returns The match, if any.
 */
function matchArtifact(
  plan: ArtifactPlan,
  artifact: Artifact,
  fields: { agenda_item_id: string | null; title: string; sequence: number },
): StoredArtifact | undefined {
  const candidates = plan.stored.filter(
    (s) => !plan.used.has(s.id) && s.type === artifact.type,
  );
  return (
    candidates.find((s) => s.urls.has(artifact.url)) ??
    candidates.find(
      (s) =>
        s.agenda_item_id === fields.agenda_item_id &&
        s.title === fields.title &&
        s.sequence === fields.sequence,
    )
  );
}

/**
 * Plans the insert or update of one artifact and its new version, if any.
 * @param plan The shared planning state.
 * @param artifact The plugin's artifact.
 * @returns Whether a version was added.
 */
async function planArtifact(
  plan: ArtifactPlan,
  artifact: Artifact,
): Promise<boolean> {
  const { ctx, statements } = plan;
  const fields = {
    agenda_item_id: artifact.agendaItemKey
      ? (plan.itemIds.get(artifact.agendaItemKey) ?? null)
      : null,
    body_id: artifact.body ? mapBody(ctx, artifact.body) : null,
    title: artifact.title,
    sequence: artifact.sequence ?? 1,
    origin: artifact.origin ?? null,
  };
  const current = matchArtifact(plan, artifact, fields);
  const id = current?.id ?? newTypeId("artifact");
  plan.used.add(id);
  const extras = mergeExtras(
    current?.extras,
    ctx.source.pluginId,
    artifact.extras,
  );
  if (current) {
    const set = changedFields(
      ctx,
      { id, current, ownerId: current.source_id, locked: plan.locks.get(id) },
      Object.assign(fields, { extras }),
      statements,
    );
    Object.assign(set, {
      source_id: current.source_id ?? ctx.source.id,
      last_import_run_id: ctx.runId,
      updated_at: ctx.now,
    });
    statements.push(
      ctx.db.updateTable("artifact").set(set).where("id", "=", id).compile(),
    );
  } else {
    const row = Object.assign(fields, {
      id,
      meeting_id: plan.meetingId,
      type: artifact.type,
      extras,
      source_id: ctx.source.id,
      last_import_run_id: ctx.runId,
    });
    statements.push(ctx.db.insertInto("artifact").values(row).compile());
  }
  return await planVersion(ctx, id, current?.latest, artifact, statements);
}

/**
 * Plans the artifacts of one meeting and any new versions.
 * @param ctx The plan context.
 * @param meetingId The meeting.
 * @param meeting The plugin's meeting.
 * @param itemIds Agenda item key → ID.
 * @param statements Where writes go.
 * @returns How many versions are added.
 */
export async function planArtifacts(
  ctx: PlanContext,
  meetingId: string,
  meeting: Meeting,
  itemIds: ReadonlyMap<string, string>,
  statements: Statements,
): Promise<number> {
  const stored = await loadArtifacts(ctx, meetingId);
  const plan: ArtifactPlan = {
    ctx,
    meetingId,
    itemIds,
    stored,
    locks: await loadLocks(
      ctx.db,
      stored.map((s) => s.id),
    ),
    used: new Set(),
    statements,
  };
  let versionsAdded = 0;
  for (const artifact of meeting.artifacts) {
    // oxlint-disable-next-line no-await-in-loop -- matching depends on which artifacts earlier ones took
    if (await planArtifact(plan, artifact)) versionsAdded += 1;
  }
  return versionsAdded;
}

/**
 * Adds a version when the artifact changed. Inline content is hashed and its
 * text kept in R2; linked files aren't downloaded here (that's the document
 * cache, #21), so only their URL and stage are compared.
 * @param ctx The plan context.
 * @param artifactId The artifact.
 * @param latest Its latest stored version, if any.
 * @param artifact The plugin's artifact.
 * @param statements Where writes go.
 * @returns Whether a version was added.
 */
async function planVersion(
  ctx: PlanContext,
  artifactId: string,
  latest: StoredArtifact["latest"],
  artifact: Artifact,
  statements: Statements,
): Promise<boolean> {
  const inline = artifact.inline;
  const contentHash = inline ? await sha256Hex(inline.text) : null;
  const stage = artifact.stage ?? null;
  if (
    latest &&
    !versionDiffers(latest, { sourceUrl: artifact.url, contentHash, stage })
  ) {
    return false;
  }
  const versionId = newTypeId("artifact_version");
  let r2Key: string | null = null;
  if (inline) {
    r2Key = `artifacts/${artifactId}/${versionId}`;
    await ctx.blobs.put(r2Key, inline.text, {
      httpMetadata: { contentType: inline.mediaType },
    });
  }
  statements.push(
    ctx.db
      .insertInto("artifact_version")
      .values({
        id: versionId,
        artifact_id: artifactId,
        source_url: artifact.url,
        retrieved_at: ctx.now,
        media_type: inline?.mediaType ?? artifact.mediaType ?? null,
        byte_size: inline ? byteLength(inline.text) : null,
        content_hash: contentHash,
        r2_key: r2Key,
        stage,
      })
      .compile(),
  );
  return true;
}
