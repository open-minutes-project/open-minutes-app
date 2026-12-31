/** Admin-only meeting edits: validation, field locks, and audit events. */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent } from "./audit.ts";
import {
  buildFieldLock,
  firstEditError,
  isValidIanaTimeZone,
  isValidInstant,
  isValidWebUrl,
  type EditContext,
  type EditErrors,
} from "./edit-utils.ts";
import type { Db } from "./index.ts";
import {
  ADMIN_MEETING_FIELDS,
  MEETING_STATUSES,
  type AdminMeetingChanges,
  type AdminMeetingField,
  type AdminMeetingValues,
} from "./meeting-edits.ts";

/**
 * A meeting's current values for the admin edit form.
 * @param db The database.
 * @param id A meeting TypeID.
 * @returns The values, or undefined when there's no such meeting.
 */
export async function adminMeetingFieldValues(
  db: Db,
  id: string,
): Promise<AdminMeetingValues | undefined> {
  const row = await db
    .selectFrom("meeting")
    .select([
      "title",
      "status",
      "start_at",
      "end_at",
      "time_zone",
      "location",
      "closed",
      "url",
    ])
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  const { closed, ...rest } = row;
  return { ...rest, closed: closed === 1 };
}

/**
 * Whose meeting it is: its convening body and that body's place.
 * @param db The database.
 * @param id A meeting TypeID.
 * @returns Both names, or undefined when the meeting has no public body.
 */
export async function meetingHolder(
  db: Db,
  id: string,
): Promise<{ bodyName: string; placeName: string } | undefined> {
  return await db
    .selectFrom("meeting_body as mb")
    .innerJoin("body as b", "b.id", "mb.body_id")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select(["b.name as bodyName", "j.name as placeName"])
    .where("mb.meeting_id", "=", id)
    .orderBy("mb.position")
    .limit(1)
    .executeTakeFirst();
}

/**
 * Checks a normalized admin change set, including whether the effective end is
 * before the effective start.
 * @param current The meeting's values now.
 * @param changes The proposed admin changes.
 * @returns Field-specific errors; empty when valid.
 */
export function validateAdminMeetingChanges(
  current: AdminMeetingValues,
  changes: AdminMeetingChanges,
): EditErrors {
  const errors: EditErrors = {};
  const next = { ...current, ...changes };
  if (!next.title?.trim()) errors.title = "Enter the meeting's title";
  else if (next.title.trim().length > 300) errors.title = "Shorten the title";
  if (!MEETING_STATUSES.includes(next.status)) {
    errors.status = "Choose a valid status";
  }
  if (!isValidIanaTimeZone(next.time_zone)) {
    errors.timeZone = "Choose a valid time zone";
  }
  if (!isValidInstant(next.start_at)) {
    errors.startTime = "Enter a valid start date and time";
  }
  if (next.end_at !== null && !isValidInstant(next.end_at)) {
    errors.endTime = "Enter a valid end date and time";
  }
  if (
    next.end_at !== null &&
    isValidInstant(next.end_at) &&
    isValidInstant(next.start_at) &&
    Date.parse(next.end_at) < Date.parse(next.start_at)
  ) {
    errors.endTime = "The end time must not be before the start time";
  }
  if (next.location !== null && next.location.length > 500) {
    errors.location = "Shorten the location";
  }
  if (next.url !== null && !isValidWebUrl(next.url)) {
    errors.url =
      "Enter a complete web address starting with http:// or https://";
  }
  return errors;
}

/**
 * Which admin-only fields differ from the current values. Times compare as
 * instants, so `18:00:00Z` and `18:00:00.000Z` are the same.
 * @param current The meeting's values now.
 * @param changes Proposed values.
 * @returns Changed fields in canonical order.
 */
export function changedAdminMeetingFields(
  current: AdminMeetingValues,
  changes: AdminMeetingChanges,
): AdminMeetingField[] {
  return ADMIN_MEETING_FIELDS.filter((field) => {
    if (!(field in changes)) return false;
    const next = changes[field] ?? null;
    const now = current[field];
    if ((field === "start_at" || field === "end_at") && next && now) {
      return Date.parse(String(next)) !== Date.parse(String(now));
    }
    return next !== now;
  });
}

/**
 * Builds the row update for a normalized meeting change set.
 * @param db The database.
 * @param id The meeting.
 * @param next The complete resulting values.
 * @param now When the edit happened.
 * @returns The compiled update.
 */
function buildMeetingUpdate(
  db: Db,
  id: string,
  next: AdminMeetingValues,
  now: string,
): CompiledQuery {
  return db
    .updateTable("meeting")
    .set({
      title: next.title,
      status: next.status,
      start_at: next.start_at,
      end_at: next.end_at,
      time_zone: next.time_zone,
      location: next.location,
      closed: next.closed ? 1 : 0,
      url: next.url,
      updated_at: now,
    })
    .where("id", "=", id)
    .compile();
}

/**
 * Builds the statements for an admin's direct edit: update the row, lock every
 * changed field against imports, and record one audit event per field.
 * @param db The database.
 * @param id The meeting.
 * @param changes The new values.
 * @param context Who, why and when.
 * @returns Statements, empty when nothing changes; undefined when missing.
 */
export async function buildAdminMeetingEdit(
  db: Db,
  id: string,
  changes: AdminMeetingChanges,
  context: EditContext,
): Promise<CompiledQuery[] | undefined> {
  const current = await adminMeetingFieldValues(db, id);
  if (!current) return undefined;
  const next = { ...current, ...changes };
  const problem = firstEditError(validateAdminMeetingChanges(current, changes));
  if (problem) throw new Error(problem);
  const changed = changedAdminMeetingFields(current, changes);
  if (changed.length === 0) return [];
  const statements: CompiledQuery[] = [
    buildMeetingUpdate(db, id, next, context.now),
    // A person gave the time.
    ...(changed.includes("start_at")
      ? [
          db
            .updateTable("meeting")
            .set({ start_time_unknown: 0 })
            .where("id", "=", id)
            .compile(),
        ]
      : []),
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
        after: next[field],
        proposalId: context.proposal?.id ?? null,
        note: context.note ?? null,
        evidenceUrl: context.evidenceUrl ?? null,
        now: context.now,
      }),
    );
  }
  return statements;
}
