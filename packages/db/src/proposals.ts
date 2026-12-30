/**
 * Proposals (ADR 0012): changes contributors ask for and problems readers
 * report, which wait for an admin.
 */
import { sql, type SqlBool, type CompiledQuery, type Selectable } from "kysely";

import { contactEmail } from "./account-email.ts";
import { buildAuditEvent, type Actor } from "./audit.ts";
import type { Db } from "./index.ts";
import type {
  ProposalKind,
  ProposalStatus,
  ProposalTable,
} from "./schema-auth.ts";
import { newTypeId } from "./typeid.ts";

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
    .where((eb) =>
      kinds.includes("report")
        ? eb.or([
            eb("kind", "in", kinds),
            sql<SqlBool>`target_id GLOB 'census_*'`,
          ])
        : eb.and([
            eb("kind", "in", kinds),
            sql<SqlBool>`target_id NOT GLOB 'census_*'`,
          ]),
    )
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
  proposedBy: {
    id: string;
    name: string;
    /** Null for an account without an address (ADR 0026). */
    email: string | null;
    role: string;
  };
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
}

/**
 * Lists proposals, oldest first for review or newest first for a proposer.
 * @param db The database.
 * @param filter Which to list.
 * @param filter.status Only this status.
 * @param filter.forSetup Pending or approved requests for setup.
 * @param filter.proposedBy Only this person's.
 * @param filter.kind Only this kind.
 * @param filter.targetId Only this record or directory listing.
 * @param filter.id Only this one.
 * @param filter.limit At most this many.
 * @param filter.offset Skip earlier results for account history.
 * @returns The proposals.
 */
export async function listProposals(
  db: Db,
  filter: {
    status?: ProposalStatus | undefined;
    forSetup?: boolean;
    proposedBy?: string | undefined;
    kind?: ProposalKind | undefined;
    targetId?: string | undefined;
    id?: string | undefined;
    limit?: number | undefined;
    offset?: number;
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
    .$if(Boolean(filter.forSetup), (q) =>
      q.where("p.status", "in", ["pending", "approved"]),
    )
    .$if(filter.status !== undefined, (q) =>
      q.where("p.status", "=", filter.status!),
    )
    .$if(filter.proposedBy !== undefined, (q) =>
      q.where("p.proposed_by", "=", filter.proposedBy!),
    )
    .$if(filter.kind !== undefined, (q) => q.where("p.kind", "=", filter.kind!))
    .$if(filter.targetId !== undefined, (q) =>
      q.where("p.target_id", "=", filter.targetId!),
    )
    .$if(filter.id !== undefined, (q) => q.where("p.id", "=", filter.id!))
    .orderBy("p.created_at", filter.proposedBy ? "desc" : "asc")
    .orderBy("p.id")
    .limit(filter.limit ?? 200)
    .offset(filter.offset ?? 0)
    .execute();
  return rows.map((row) => toProposalView(row));
}

/**
 * Shapes a proposal row, joined with its proposer, for callers.
 * @param row The row.
 * @returns The proposal.
 */
function toProposalView(
  row: Selectable<ProposalTable> & {
    user_name: string;
    user_email: string;
    user_role: string;
  },
): ProposalView {
  return {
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
      email: contactEmail(row.user_email),
      role: row.user_role,
    },
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
  };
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
