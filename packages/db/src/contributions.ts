/**
 * Proposals, edits and the audit trail (ADR 0012). Contributors propose; an
 * admin approves, which applies the change through the same statements an
 * admin's own edit uses. Every change is an append-only `audit_event`.
 */
import { sql, type CompiledQuery } from "kysely";

import type { Db } from "./index.ts";
import type { ProposalKind, ProposalStatus } from "./schema-contributions.ts";
import type { MeetingStatus } from "./schema-meetings.ts";
import { newTypeId } from "./typeid.ts";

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

/** Who did something, and their role at the time. */
export interface Actor {
  id: string;
  role: string;
}

/** One audit event to record. */
export interface AuditInput {
  actor: Actor;
  /** Such as `meeting.edit` or `proposal.reject`. */
  action: string;
  targetId: string;
  field?: string | null;
  before?: unknown;
  after?: unknown;
  proposalId?: string | null;
  note?: string | null;
  evidenceUrl?: string | null;
  now: string;
}

/**
 * Builds the insert for one audit event.
 * @param db The database.
 * @param event What happened.
 * @returns The statement, to run in the same batch as the change.
 */
export function buildAuditEvent(db: Db, event: AuditInput): CompiledQuery {
  return db
    .insertInto("audit_event")
    .values({
      id: newTypeId("audit_event"),
      actor_id: event.actor.id,
      actor_role: event.actor.role,
      action: event.action,
      target_id: event.targetId,
      field: event.field ?? null,
      before: event.before === undefined ? null : JSON.stringify(event.before),
      after: event.after === undefined ? null : JSON.stringify(event.after),
      proposal_id: event.proposalId ?? null,
      note: event.note ?? null,
      evidence_url: event.evidenceUrl ?? null,
      at: event.now,
    })
    .compile();
}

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
  const changed = MEETING_FIELDS.filter(
    (f) => f in changes && changes[f] !== current[f],
  );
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
  const setBy = context.proposal ? "user" : "moderator";
  const setterId = context.proposal?.proposedBy ?? context.actor.id;
  for (const field of changed) {
    statements.push(
      db
        .insertInto("field_provenance")
        .values({
          record_id: id,
          field,
          set_by: setBy,
          setter_id: setterId,
          set_at: context.now,
          locked: 1,
        })
        .onConflict((oc) =>
          oc.columns(["record_id", "field"]).doUpdateSet({
            set_by: setBy,
            setter_id: setterId,
            set_at: context.now,
            locked: 1,
            pending_value: null,
            pending_at: null,
          }),
        )
        .compile(),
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

/** One person-made change to a field, as the public sees it. */
export interface Correction {
  field: string;
  before: unknown;
  after: unknown;
  /** "contributor" when it came from an approved proposal, else "admin". */
  by: "contributor" | "admin";
  note: string | null;
  evidenceUrl: string | null;
  at: string;
}

/**
 * Lists the corrections people made to a record, newest first. Says which
 * role made each, not who (ADR 0012).
 * @param db The database.
 * @param recordId A TypeID.
 * @returns The corrections.
 */
export async function listCorrections(
  db: Db,
  recordId: string,
): Promise<Correction[]> {
  const rows = await db
    .selectFrom("audit_event")
    .select(["field", "before", "after", "proposal_id", "note", "evidence_url"])
    .select("at")
    .where("target_id", "=", recordId)
    .where("action", "=", "meeting.edit")
    .orderBy("at", "desc")
    .orderBy("id", "desc")
    .execute();
  return rows.map((row) => ({
    field: row.field ?? "",
    before: row.before === null ? null : JSON.parse(row.before),
    after: row.after === null ? null : JSON.parse(row.after),
    by: row.proposal_id ? "contributor" : "admin",
    note: row.note,
    evidenceUrl: row.evidence_url,
    at: row.at,
  }));
}

/** A proposal to save. */
export interface ProposalInput {
  kind: ProposalKind;
  targetId: string;
  changes: Record<string, unknown>;
  base: Record<string, unknown>;
  reason: string;
  evidenceUrl: string | null;
  proposedBy: string;
  now: string;
}

/**
 * Saves a pending proposal or report.
 * @param db The database.
 * @param input What, about which record, why, by whom and when.
 * @returns The proposal's ID.
 */
export async function createProposal(
  db: Db,
  input: ProposalInput,
): Promise<string> {
  const id = newTypeId("proposal");
  await db
    .insertInto("proposal")
    .values({
      id,
      kind: input.kind,
      target_id: input.targetId,
      changes: JSON.stringify(input.changes),
      base: JSON.stringify(input.base),
      reason: input.reason,
      evidence_url: input.evidenceUrl,
      status: "pending",
      proposed_by: input.proposedBy,
      created_at: input.now,
    })
    .execute();
  return id;
}

/**
 * Counts a person's proposals, for limits.
 * @param db The database.
 * @param userId Who.
 * @param since Count those made after this time, ISO 8601.
 * @param kinds Which kinds to count.
 * @returns Made since then, and still pending (of any age).
 */
export async function countProposals(
  db: Db,
  userId: string,
  since: string,
  kinds: readonly ProposalKind[],
): Promise<{ recent: number; pending: number }> {
  const row = await db
    .selectFrom("proposal")
    .select((eb) => [
      eb.fn
        .sum<number>(
          eb.case().when("created_at", ">=", since).then(1).else(0).end(),
        )
        .as("recent"),
      eb.fn
        .sum<number>(
          eb.case().when("status", "=", "pending").then(1).else(0).end(),
        )
        .as("pending"),
    ])
    .where("proposed_by", "=", userId)
    .where("kind", "in", kinds)
    .executeTakeFirstOrThrow();
  return { recent: Number(row.recent ?? 0), pending: Number(row.pending ?? 0) };
}

/** A proposal, as reviewers and proposers see it. */
export interface ProposalView {
  id: string;
  kind: ProposalKind;
  targetId: string;
  changes: Record<string, unknown>;
  base: Record<string, unknown>;
  reason: string;
  evidenceUrl: string | null;
  status: ProposalStatus;
  proposedBy: { id: string; name: string; email: string; role: string };
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
}

/**
 * Lists proposals, oldest first for review or newest first for a proposer.
 * @param db The database.
 * @param filter Which to list.
 * @param filter.status Only this status.
 * @param filter.proposedBy Only this person's.
 * @param filter.kind Only this kind.
 * @param filter.id Only this one.
 * @param filter.limit At most this many.
 * @returns The proposals.
 */
export async function listProposals(
  db: Db,
  filter: {
    status?: ProposalStatus | undefined;
    proposedBy?: string | undefined;
    kind?: ProposalKind | undefined;
    id?: string | undefined;
    limit?: number | undefined;
  },
): Promise<ProposalView[]> {
  const rows = await db
    .selectFrom("proposal as p")
    .innerJoin("auth_user as u", "u.id", "p.proposed_by")
    .selectAll("p")
    .select([
      "u.name as user_name",
      "u.email as user_email",
      "u.role as user_role",
    ])
    .$if(filter.status !== undefined, (q) =>
      q.where("p.status", "=", filter.status!),
    )
    .$if(filter.proposedBy !== undefined, (q) =>
      q.where("p.proposed_by", "=", filter.proposedBy!),
    )
    .$if(filter.kind !== undefined, (q) => q.where("p.kind", "=", filter.kind!))
    .$if(filter.id !== undefined, (q) => q.where("p.id", "=", filter.id!))
    .orderBy("p.created_at", filter.proposedBy ? "desc" : "asc")
    .orderBy("p.id")
    .limit(filter.limit ?? 200)
    .execute();
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    targetId: row.target_id,
    changes: JSON.parse(row.changes) as Record<string, unknown>,
    base: JSON.parse(row.base) as Record<string, unknown>,
    reason: row.reason,
    evidenceUrl: row.evidence_url,
    status: row.status,
    proposedBy: {
      id: row.proposed_by,
      name: row.user_name,
      email: row.user_email,
      role: row.user_role,
    },
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
  }));
}

/**
 * Counts pending proposals and reports, for the header.
 * @param db The database.
 * @returns How many wait for review.
 */
export async function countPendingProposals(db: Db): Promise<number> {
  const row = await db
    .selectFrom("proposal")
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .where("status", "=", "pending")
    .executeTakeFirstOrThrow();
  return Number(row.n);
}

/**
 * Builds the statements that close a pending proposal and record why.
 * Matches only while it's still pending, so two reviewers can't both decide.
 * @param db The database.
 * @param proposal The proposal's ID and the record it's about.
 * @param proposal.id The proposal.
 * @param proposal.targetId The record it's about.
 * @param decision The outcome, who decided, why and when.
 * @param decision.status The new status.
 * @param decision.actor Who decided.
 * @param decision.note Why, for rejections.
 * @param decision.now The time, ISO 8601.
 * @returns The statements.
 */
export function buildDecision(
  db: Db,
  proposal: { id: string; targetId: string },
  decision: {
    status: Exclude<ProposalStatus, "pending">;
    actor: Actor;
    note: string | null;
    now: string;
  },
): CompiledQuery[] {
  return [
    db
      .updateTable("proposal")
      .set({
        status: decision.status,
        reviewed_by: decision.actor.id,
        reviewed_at: decision.now,
        review_note: decision.note,
      })
      .where("id", "=", proposal.id)
      .where("status", "=", "pending")
      .compile(),
    buildAuditEvent(db, {
      actor: decision.actor,
      action: `proposal.${decision.status}`,
      targetId: proposal.targetId,
      proposalId: proposal.id,
      note: decision.note,
      now: decision.now,
    }),
  ];
}

/**
 * Takes one use of a fixed-window rate limit.
 * @param db The database.
 * @param key What's limited, such as `sign-in:<hash>`.
 * @param limit The window and how many uses it allows.
 * @param limit.windowMs The window, in milliseconds.
 * @param limit.max Uses allowed per window.
 * @param limit.now The time.
 * @returns `true` when this use is within the limit.
 */
export async function takeRateLimit(
  db: Db,
  key: string,
  limit: { windowMs: number; max: number; now: Date },
): Promise<boolean> {
  const now = limit.now.toISOString();
  const cutoff = new Date(limit.now.getTime() - limit.windowMs).toISOString();
  const row = await db
    .insertInto("rate_counter")
    .values({ key, window_start: now, count: 1 })
    .onConflict((oc) =>
      oc.column("key").doUpdateSet({
        count: sql<number>`CASE WHEN rate_counter.window_start < ${cutoff} THEN 1 ELSE rate_counter.count + 1 END`,
        window_start: sql<string>`CASE WHEN rate_counter.window_start < ${cutoff} THEN ${now} ELSE rate_counter.window_start END`,
      }),
    )
    .returning("count")
    .executeTakeFirstOrThrow();
  return row.count <= limit.max;
}
