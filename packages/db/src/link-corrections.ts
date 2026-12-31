/**
 * Correcting where a record's link leads (ADR 0028). The right address
 * becomes the record's newest version, and is locked so imports keep it.
 */
import { sql, type CompiledQuery } from "kysely";

import { buildAuditEvent } from "./audit.ts";
import { buildFieldLock, type EditContext } from "./edit-utils.ts";
import type { Db } from "./index.ts";
import { newTypeId } from "./typeid.ts";
import { youTubeVideoId } from "./youtube.ts";

/** The `field_provenance` field that keeps imports from changing a link. */
export const LINK_FIELD = "source_url";

/** A record's right address. */
export interface LinkCorrection {
  artifactId: string;
  url: string;
  /**
   * Whether it's the same document at another address. Otherwise what was
   * read from the old one, such as the officials it named, is forgotten.
   */
  sameDocument: boolean;
}

/**
 * Loads the record a correction is about, with its newest version.
 * @param db The database.
 * @param artifactId The record.
 * @returns It, or undefined when it's gone or was never linked.
 */
async function loadLinked(db: Db, artifactId: string) {
  return await db
    .selectFrom("artifact as a")
    .innerJoin("artifact_version as v", "v.artifact_id", "a.id")
    .select([
      "a.id",
      "a.type",
      "a.meeting_id as meetingId",
      "a.extras",
      "v.source_url as url",
      "v.stage",
    ])
    .where("a.id", "=", artifactId)
    .orderBy("v.retrieved_at", "desc")
    .orderBy("v.created_at", "desc")
    .orderBy("v.id", "desc")
    .executeTakeFirst();
}

/**
 * The host's notes on a record, naming the video its new address plays. The
 * player, captions and transcription all go by it.
 * @param extras The artifact's extras JSON.
 * @param url The new address.
 * @returns The new extras JSON.
 */
function extrasFor(extras: string, url: string): string {
  const { youtubeId: _old, ...rest } = JSON.parse(extras) as Record<
    string,
    unknown
  >;
  const youtubeId = youTubeVideoId(url);
  return JSON.stringify(youtubeId ? { ...rest, youtubeId } : rest);
}

/**
 * Forgets who a document named, when its new address is another document.
 * @param db The database.
 * @param artifactId The record.
 * @returns The statement.
 */
function buildForgetOfficials(db: Db, artifactId: string): CompiledQuery {
  return db
    .deleteFrom("document_official")
    .where("artifact_id", "=", artifactId)
    .compile();
}

/**
 * Builds the statements that give a record its right address.
 * @param db The database.
 * @param correction The record and address.
 * @param context Who says so and when.
 * @returns The statements, empty when that's its address already; undefined
 *   when the record is gone.
 */
export async function buildCorrectLink(
  db: Db,
  correction: LinkCorrection,
  context: EditContext,
): Promise<CompiledQuery[] | undefined> {
  const record = await loadLinked(db, correction.artifactId);
  if (!record) return undefined;
  const { url, sameDocument } = correction;
  if (record.url === url) return [];
  const isMedia = record.type === "video" || record.type === "audio";
  return [
    db
      .insertInto("artifact_version")
      .values({
        id: newTypeId("artifact_version"),
        artifact_id: record.id,
        source_url: url,
        // Never older than the version it replaces, or it wouldn't show.
        retrieved_at: sql<string>`max(${context.now}, (SELECT max(retrieved_at) FROM artifact_version WHERE artifact_id = ${record.id}))`,
        stage: record.stage,
      })
      .compile(),
    db
      .updateTable("artifact")
      .set({
        ...(isMedia ? { extras: extrasFor(record.extras, url) } : {}),
        // Nobody has read what's at the new address yet.
        content_checked_at: null,
        updated_at: context.now,
      })
      .where("id", "=", record.id)
      .compile(),
    ...(sameDocument ? [] : [buildForgetOfficials(db, record.id)]),
    buildFieldLock(db, record.id, LINK_FIELD, context),
    buildAuditEvent(db, {
      actor: context.actor,
      action: "record.link",
      targetId: record.meetingId,
      field: record.id,
      before: record.url,
      after: url,
      proposalId: context.proposal?.id ?? null,
      note: context.note ?? null,
      now: context.now,
    }),
  ];
}
