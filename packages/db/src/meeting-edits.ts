/**
 * Changes to a meeting's details by people (ADR 0012): an admin's edit, or a
 * contributor's proposal once approved. Each changed field is locked against
 * imports and recorded in the audit trail.
 */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent, type Actor } from "./audit.ts";
import type { Db } from "./index.ts";
import type { MeetingStatus } from "./schema-meetings.ts";

/** Meeting fields a contributor may propose changing. */
export const MEETING_FIELDS = [
  "title",
  "status",
  "start_at",
  "location",
] as const;

export type MeetingField = (typeof MEETING_FIELDS)[number];

export const MEETING_STATUSES: readonly MeetingStatus[] = [
  "scheduled",
  "held",
  "cancelled",
  "rescheduled",
];

/** Proposed values for some of a meeting's fields. */
export type MeetingChanges = Partial<Record<MeetingField, string | null>>;

/**
 * A meeting's current values for the fields contributors may change.
 * @param db The database.
 * @param id A meeting TypeID.
 * @returns The values, or undefined when there's no such meeting.
 */
export async function meetingFieldValues(
  db: Db,
  id: string,
): Promise<Record<MeetingField, string | null> | undefined> {
  const row = await db
    .selectFrom("meeting")
    .select(["title", "status", "start_at", "location"])
    .where("id", "=", id)
    .executeTakeFirst();
  return row;
}

/**
 * Which proposed values differ from the current ones. Start times compare as
 * instants, so `18:00:00Z` and `18:00:00.000Z` are the same.
 * @param current The meeting's values now.
 * @param changes Proposed values.
 * @returns The fields that would change.
 */
export function changedMeetingFields(
  current: Record<MeetingField, string | null>,
  changes: MeetingChanges,
): MeetingField[] {
  return MEETING_FIELDS.filter((field) => {
    if (!(field in changes)) return false;
    const next = changes[field] ?? null;
    const now = current[field];
    if (field === "start_at" && next && now) {
      return Date.parse(next) !== Date.parse(now);
    }
    return next !== now;
  });
}

/** How an edit came about, for provenance and the audit trail. */
export interface EditContext {
  /** The admin applying it. */
  actor: Actor;
  /** The proposal it came from; omit for an admin's own edit. */
  proposal?: { id: string; proposedBy: string } | undefined;
  note?: string | null;
  evidenceUrl?: string | null;
  now: string;
}

/**
 * Builds the statement that marks a field as set by a person and locks it
 * against imports (ADR 0006). An approved proposal is the proposer's (`user`);
 * an admin's own edit is `moderator`.
 * @param db The database.
 * @param id The record.
 * @param field The column.
 * @param context Who, and when.
 * @returns The statement.
 */
function buildFieldLock(
  db: Db,
  id: string,
  field: string,
  context: EditContext,
): CompiledQuery {
  const setBy = context.proposal ? "user" : "moderator";
  const setterId = context.proposal?.proposedBy ?? context.actor.id;
  const values = {
    set_by: setBy,
    setter_id: setterId,
    set_at: context.now,
    locked: 1,
  } as const;
  return db
    .insertInto("field_provenance")
    .values({ record_id: id, field, ...values })
    .onConflict((oc) =>
      oc
        .columns(["record_id", "field"])
        .doUpdateSet({ ...values, pending_value: null, pending_at: null }),
    )
    .compile();
}

/**
 * Builds the statements that change a meeting's fields, lock each changed
 * field against imports (ADR 0006), and record each change. Fields whose
 * value wouldn't change are skipped.
 * @param db The database.
 * @param id The meeting.
 * @param changes The new values.
 * @param context Who, why and when.
 * @returns The statements, empty when nothing changes; undefined when there's
 *   no such meeting.
 */
export async function buildMeetingEdit(
  db: Db,
  id: string,
  changes: MeetingChanges,
  context: EditContext,
): Promise<CompiledQuery[] | undefined> {
  const current = await meetingFieldValues(db, id);
  if (!current) return undefined;
  const changed = changedMeetingFields(current, changes);
  if (changed.length === 0) return [];
  const set: Partial<Record<MeetingField, string | null>> = {};
  for (const field of changed) set[field] = changes[field] ?? null;
  if (set.title === null || set.status === null || set.start_at === null) {
    throw new Error("A meeting's title, status and start time are required");
  }
  const statements: CompiledQuery[] = [
    db
      .updateTable("meeting")
      .set({
        ...(set as { title?: string; start_at?: string; location?: string }),
        ...(set.status ? { status: set.status as MeetingStatus } : {}),
        updated_at: context.now,
      })
      .where("id", "=", id)
      .compile(),
  ];
  for (const field of changed) {
    statements.push(
      buildFieldLock(db, id, field, context),
      buildAuditEvent(db, {
        actor: context.actor,
        action: "meeting.edit",
        targetId: id,
        field,
        before: current[field],
        after: set[field],
        proposalId: context.proposal?.id ?? null,
        note: context.note ?? null,
        evidenceUrl: context.evidenceUrl ?? null,
        now: context.now,
      }),
    );
  }
  return statements;
}
