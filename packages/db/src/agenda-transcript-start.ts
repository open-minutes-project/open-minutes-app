/**
 * Verified annotations of where an agenda item's discussion starts in a
 * transcript (#134). Only a person who checked the recording, or the source
 * itself, sets one; nothing is estimated from similar words.
 */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent } from "./audit.ts";
import {
  buildFieldLock,
  isValidWebUrl,
  type EditContext,
} from "./edit-utils.ts";
import type { Db } from "./index.ts";

/** Where an item starts, or null to remove it. */
export type TranscriptStartInput = {
  artifactId: string;
  /** Milliseconds into that transcript. */
  offset: number;
} | null;

/** The result of checking an annotation. */
export type TranscriptStartPlan =
  | { ok: true; statements: CompiledQuery[] }
  | { ok: false; status: 404 | 422; message: string };

/**
 * Reads an annotation from a request body.
 * @param input The body: `{ artifactId, offset }`, or `{ artifactId: null }`
 *   to remove the item's start.
 * @returns The annotation, or undefined when it's malformed.
 */
export function parseTranscriptStartInput(
  input: unknown,
): TranscriptStartInput | undefined {
  if (!input || typeof input !== "object") return undefined;
  const { artifactId, offset } = input as Record<string, unknown>;
  if (artifactId === null) return null;
  if (typeof artifactId !== "string" || typeof offset !== "number") {
    return undefined;
  }
  if (!Number.isInteger(offset) || offset < 0) return undefined;
  return { artifactId, offset };
}

/**
 * Whether an artifact is one of a meeting's transcripts.
 * @param db The database.
 * @param meetingId The meeting.
 * @param artifactId The artifact.
 * @returns True if it is.
 */
async function isMeetingTranscript(
  db: Db,
  meetingId: string,
  artifactId: string,
): Promise<boolean> {
  const row = await db
    .selectFrom("artifact")
    .select("id")
    .where("id", "=", artifactId)
    .where("meeting_id", "=", meetingId)
    .where("type", "=", "transcript")
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * Builds the change, its field lock and its audit event.
 * @param db The database.
 * @param itemId The agenda item.
 * @param change What it was and what it becomes.
 * @param change.before The stored start, if any.
 * @param change.after The new start, or null.
 * @param context Who, when, and the evidence they checked.
 * @returns The statements, to run in one batch.
 */
function buildStatements(
  db: Db,
  itemId: string,
  change: { before: TranscriptStartInput; after: TranscriptStartInput },
  context: EditContext,
): CompiledQuery[] {
  const { after } = change;
  return [
    db
      .updateTable("agenda_item")
      .set({
        transcript_artifact_id: after?.artifactId ?? null,
        transcript_start_ms: after?.offset ?? null,
        updated_at: context.now,
      })
      .where("id", "=", itemId)
      .compile(),
    buildFieldLock(db, itemId, "transcript_start", context),
    buildAuditEvent(db, {
      actor: context.actor,
      action: "agenda_item.transcript_start",
      targetId: itemId,
      field: "transcript_start",
      before: change.before,
      after,
      note: context.note ?? null,
      evidenceUrl: context.evidenceUrl ?? null,
      now: context.now,
    }),
  ];
}

/**
 * Plans setting or removing an agenda item's transcript start, with a field
 * lock and an audit event, in one batch. The transcript must be one of the
 * item's own meeting's transcripts.
 * @param db The database.
 * @param itemId The agenda item.
 * @param start Where it starts, or null to remove it.
 * @param context Who, when, and the evidence they checked.
 * @returns The statements, or why not.
 */
export async function planTranscriptStart(
  db: Db,
  itemId: string,
  start: TranscriptStartInput,
  context: EditContext,
): Promise<TranscriptStartPlan> {
  const item = await db
    .selectFrom("agenda_item")
    .select([
      "meeting_id",
      "transcript_artifact_id as artifactId",
      "transcript_start_ms as offset",
    ])
    .where("id", "=", itemId)
    .executeTakeFirst();
  if (!item) return { ok: false, status: 404, message: "No such agenda item" };
  if (
    start &&
    !(await isMeetingTranscript(db, item.meeting_id, start.artifactId))
  ) {
    return {
      ok: false,
      status: 422,
      message: "Choose one of this meeting's transcripts",
    };
  }
  if (context.evidenceUrl && !isValidWebUrl(context.evidenceUrl)) {
    return { ok: false, status: 422, message: "Enter a valid evidence link" };
  }
  const before =
    item.artifactId && item.offset !== null
      ? { artifactId: item.artifactId, offset: item.offset }
      : null;
  return {
    ok: true,
    statements: buildStatements(db, itemId, { before, after: start }, context),
  };
}
