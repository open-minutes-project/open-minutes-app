/**
 * Plans the writes for one validated meeting: find it by identifiers, update
 * or create it, and replace its bodies, closed-session citations, agenda and
 * artifacts. Reads happen here; every write is collected and run as one D1
 * batch, so a meeting is stored whole or not at all.
 */
import { newTypeId } from "@pma/db";
import {
  parseCitations,
  profileFor,
  stateDivisionId,
  type StateProfile,
} from "@pma/legal";
import type { Meeting } from "@pma/source-sdk";

import { findMeeting } from "./find-meeting.ts";
import {
  addIdentifiers,
  changedFields,
  loadLocks,
  mapMeetingBodies,
  mergeExtras,
  type PlanContext,
  type Statements,
} from "./plan.ts";
import { planArtifacts } from "./upsert-artifacts.ts";
import { planAgendaItems } from "./upsert-items.ts";

/** The outcome of planning one meeting. */
export interface MeetingPlan {
  meetingId: string;
  created: boolean;
  versionsAdded: number;
  statements: Statements;
}

/**
 * The legal profile of the state a body's jurisdiction lies in.
 * @param ctx The plan context.
 * @param bodyId The convening body.
 * @returns The state's profile, or undefined outside the US.
 */
async function stateOf(
  ctx: PlanContext,
  bodyId: string | undefined,
): Promise<StateProfile | undefined> {
  if (bodyId === undefined) return undefined;
  const row = await ctx.db
    .selectFrom("body")
    .innerJoin("jurisdiction", "jurisdiction.id", "body.jurisdiction_id")
    .select("jurisdiction.division_id")
    .where("body.id", "=", bodyId)
    .executeTakeFirst();
  return row === undefined ? undefined : profileFor(row.division_id);
}

/**
 * Resolves the ref of a replacement meeting to a meeting this source wrote.
 * @param ctx The plan context.
 * @param ref The replacement's ref, if any.
 * @returns Its ID, or null when it isn't imported yet.
 */
async function resolveRef(
  ctx: PlanContext,
  ref: string | undefined,
): Promise<string | null> {
  if (ref === undefined) return null;
  const row = await ctx.db
    .selectFrom("meeting")
    .select("id")
    .where("source_id", "=", ctx.source.id)
    .where("source_ref", "=", ref)
    .executeTakeFirst();
  return row?.id ?? null;
}

/**
 * Plans the closed-session citations for a meeting, replacing old ones.
 * @param ctx The plan context.
 * @param meetingId The meeting.
 * @param meeting The plugin's meeting.
 * @param bodyId The convening body, whose state reads the citations.
 * @param statements Where writes go.
 */
async function planClosedAuthorities(
  ctx: PlanContext,
  meetingId: string,
  meeting: Meeting,
  bodyId: string | undefined,
  statements: Statements,
): Promise<void> {
  statements.push(
    ctx.db
      .deleteFrom("meeting_closed_authority")
      .where("meeting_id", "=", meetingId)
      .compile(),
  );
  if (!meeting.closed || meeting.closedAuthority === undefined) return;
  const state = await stateOf(ctx, bodyId);
  const citations =
    state?.citations === undefined
      ? []
      : parseCitations(meeting.closedAuthority, state.citations);
  const known =
    state === undefined || citations.length === 0
      ? []
      : await ctx.db
          .selectFrom("legal_authority")
          .select(["id", "citation"])
          .where("division_id", "=", stateDivisionId(state.code))
          .where("citation", "in", citations)
          .execute();
  const byCitation = new Map(known.map((k) => [k.citation, k.id]));
  const rows =
    citations.length === 0
      ? [{ legal_authority_id: null, cited_text: meeting.closedAuthority }]
      : citations.map((c) => ({
          legal_authority_id: byCitation.get(c) ?? null,
          cited_text: c,
        }));
  statements.push(
    ctx.db
      .insertInto("meeting_closed_authority")
      .values(rows.map((r) => Object.assign(r, { meeting_id: meetingId })))
      .compile(),
  );
}

type StoredMeeting = NonNullable<Awaited<ReturnType<typeof findMeeting>>>;

/**
 * The meeting columns a plugin's record sets.
 * @param ctx The plan context.
 * @param meeting The plugin's meeting.
 * @param existing The stored meeting, if it exists.
 * @returns Column values.
 */
async function meetingFields(
  ctx: PlanContext,
  meeting: Meeting,
  existing: StoredMeeting | undefined,
) {
  return {
    title: meeting.title,
    // Proof a meeting was held (ADR 0003) may come from elsewhere, such as a
    // recording matched on the body's channel: it doesn't go away when the
    // plugin finds no minutes yet.
    status:
      existing?.status === "held" && meeting.status === "scheduled"
        ? "held"
        : meeting.status,
    rescheduled_to_id: await resolveRef(ctx, meeting.rescheduledTo),
    start_at: meeting.start,
    end_at: meeting.end ?? null,
    time_zone: meeting.timeZone,
    location: meeting.location ?? null,
    closed: meeting.closed ? 1 : 0,
    url: meeting.sourceUrl,
    extras: mergeExtras(existing?.extras, ctx.source.pluginId, meeting.extras),
  };
}

/**
 * Plans the insert or update of the meeting row itself.
 * @param ctx The plan context.
 * @param meetingId The meeting's ID.
 * @param meeting The plugin's meeting.
 * @param existing The stored meeting, if it exists.
 * @param statements Where writes are collected.
 */
async function planMeetingRow(
  ctx: PlanContext,
  meetingId: string,
  meeting: Meeting,
  existing: StoredMeeting | undefined,
  statements: Statements,
): Promise<void> {
  const fields = await meetingFields(ctx, meeting, existing);
  const tracking = {
    source_ref: meeting.ref,
    last_import_run_id: ctx.runId,
    last_raw_payload_id: ctx.rawPayloadId,
    updated_at: ctx.now,
  };
  if (!existing) {
    const row = Object.assign(fields, tracking, {
      id: meetingId,
      source_id: ctx.source.id,
    });
    statements.push(ctx.db.insertInto("meeting").values(row).compile());
    return;
  }
  const locks = await loadLocks(ctx.db, [meetingId]);
  const set = changedFields(
    ctx,
    {
      id: meetingId,
      current: existing,
      ownerId: existing.source_id,
      locked: locks.get(meetingId),
    },
    fields,
    statements,
  );
  Object.assign(set, tracking, {
    source_id: existing.source_id ?? ctx.source.id,
  });
  statements.push(
    ctx.db
      .updateTable("meeting")
      .set(set)
      .where("id", "=", meetingId)
      .compile(),
  );
}

/**
 * Plans every write for one meeting.
 * @param ctx The plan context.
 * @param meeting A validated meeting from the plugin.
 * @returns The meeting's ID, whether it's new, and the writes.
 */
export async function planMeeting(
  ctx: PlanContext,
  meeting: Meeting,
): Promise<MeetingPlan> {
  const bodyIds = mapMeetingBodies(ctx, meeting.bodies, meeting.title);
  const existing = await findMeeting(ctx, meeting, bodyIds[0] ?? "");
  const meetingId = existing?.id ?? newTypeId("meeting");
  const statements: Statements = [];
  await planMeetingRow(ctx, meetingId, meeting, existing, statements);
  addIdentifiers(ctx, meetingId, meeting.identifiers, statements);
  statements.push(
    ctx.db
      .deleteFrom("meeting_body")
      .where("meeting_id", "=", meetingId)
      .compile(),
    ctx.db
      .insertInto("meeting_body")
      .values(
        bodyIds.map((bodyId, position) => ({
          meeting_id: meetingId,
          body_id: bodyId,
          position,
        })),
      )
      .compile(),
  );
  await planClosedAuthorities(ctx, meetingId, meeting, bodyIds[0], statements);
  const itemIds = await planAgendaItems(ctx, meetingId, meeting, statements);
  const versionsAdded = await planArtifacts(
    ctx,
    meetingId,
    meeting,
    itemIds,
    statements,
  );
  return { meetingId, created: !existing, versionsAdded, statements };
}
