/**
 * Plans a meeting's artifacts and their versions (ADR 0004). An artifact is
 * matched to a stored one by any URL it was published at, then by type, item
 * and title. A new version is added only when the URL, stage or content hash
 * changed; nothing is ever deleted.
 */
import { LINK_FIELD, newTypeId } from "@pma/db";
import type { Artifact, Meeting } from "@pma/source-sdk";

import {
  changedFields,
  loadLocks,
  mapBody,
  mergeExtras,
  type PlanContext,
  type Statements,
} from "./plan.ts";
import { planVersion, type LatestVersion } from "./upsert-versions.ts";
import { withYouTubeId } from "./youtube.ts";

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
  content_checked_at: string | null;
  /** Whether its lines are parsed (transcripts). */
  has_lines: boolean;
  urls: Set<string>;
  latest: LatestVersion | undefined;
}

/**
 * Finds a meeting's transcripts whose lines are stored.
 * @param ctx The plan context.
 * @param meetingId The meeting.
 * @returns Their artifact IDs.
 */
async function parsedTranscripts(
  ctx: PlanContext,
  meetingId: string,
): Promise<Set<string>> {
  const rows = await ctx.db
    .selectFrom("transcript as t")
    .innerJoin("artifact as a", "a.id", "t.artifact_id")
    .select("t.artifact_id")
    .where("a.meeting_id", "=", meetingId)
    .execute();
  return new Set(rows.map((r) => r.artifact_id));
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
  const [artifacts, versions, parsed] = await Promise.all([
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
        "content_checked_at",
      ])
      .where("meeting_id", "=", meetingId)
      .execute(),
    ctx.db
      .selectFrom("artifact_version as v")
      .innerJoin("artifact as a", "a.id", "v.artifact_id")
      .select([
        "v.id",
        "v.artifact_id",
        "v.source_url",
        "v.content_hash",
        "v.stage",
      ])
      .where("a.meeting_id", "=", meetingId)
      .orderBy("v.retrieved_at")
      .orderBy("v.created_at")
      .execute(),
    parsedTranscripts(ctx, meetingId),
  ]);
  const byArtifact = Map.groupBy(versions, (v) => v.artifact_id);
  return artifacts.map((a) => {
    const list = byArtifact.get(a.id) ?? [];
    return Object.assign(a, {
      has_lines: parsed.has(a.id),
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
  const linked = candidates.filter((s) => s.urls.has(artifact.url));
  return (
    // A person may have pointed one record at an address that another one,
    // later in the list, is published at.
    linked.find(
      (s) =>
        s.latest?.source_url !== artifact.url ||
        !plan.locks.get(s.id)?.has(LINK_FIELD),
    ) ??
    linked[0] ??
    candidates.find(
      (s) =>
        s.agenda_item_id === fields.agenda_item_id &&
        s.title === fields.title &&
        s.sequence === fields.sequence,
    )
  );
}

/**
 * Keeps a link a person corrected (ADR 0028): the record is read from their
 * address, and the publisher's is stored for review.
 * @param plan The shared planning state.
 * @param current The stored artifact, if any.
 * @param artifact The plugin's artifact.
 * @returns The artifact at the address to use.
 */
function keepCorrectedLink(
  plan: ArtifactPlan,
  current: StoredArtifact | undefined,
  artifact: Artifact,
): Artifact {
  const kept = current?.latest?.source_url;
  if (!current || !kept || kept === artifact.url) return artifact;
  if (!plan.locks.get(current.id)?.has(LINK_FIELD)) return artifact;
  const { ctx, statements } = plan;
  statements.push(
    ctx.db
      .updateTable("field_provenance")
      .set({
        pending_value: JSON.stringify(artifact.url),
        pending_at: ctx.now,
      })
      .where("record_id", "=", current.id)
      .where("field", "=", LINK_FIELD)
      .compile(),
  );
  // The rest says how to read the publisher's file, not the one kept.
  const { via: _via, ...extras } = artifact.extras ?? {};
  const unknown = { mediaType: undefined, inline: undefined };
  return { ...artifact, ...unknown, url: kept, extras };
}

/**
 * Resolves an artifact's columns.
 * @param plan The shared planning state.
 * @param artifact The plugin's artifact.
 * @returns The columns the import sets.
 */
function artifactFields(plan: ArtifactPlan, artifact: Artifact) {
  return {
    agenda_item_id: artifact.agendaItemKey
      ? (plan.itemIds.get(artifact.agendaItemKey) ?? null)
      : null,
    body_id: artifact.body ? mapBody(plan.ctx, artifact.body) : null,
    title: artifact.title,
    sequence: artifact.sequence ?? 1,
    origin: artifact.origin ?? null,
  };
}

/**
 * Plans the insert or update of one artifact and its new version, if any.
 * @param plan The shared planning state.
 * @param published The plugin's artifact.
 * @returns Whether a version was added.
 */
async function planArtifact(
  plan: ArtifactPlan,
  published: Artifact,
): Promise<boolean> {
  const { ctx, statements } = plan;
  const fields = artifactFields(plan, published);
  const current = matchArtifact(plan, published, fields);
  const artifact = keepCorrectedLink(plan, current, published);
  const id = current?.id ?? newTypeId("artifact");
  plan.used.add(id);
  const extras = withYouTubeId(
    mergeExtras(current?.extras, ctx.source.pluginId, artifact.extras),
    artifact.type,
    artifact.url,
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
  return await planVersion(ctx, id, current, artifact, statements);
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
