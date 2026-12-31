/** Saving a proposal within its sender's limits (ADR 0012, 0028). */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type { ProposalInput } from "./proposals.ts";
import type { ProposalKind, ProposerRole } from "./schema-auth.ts";
import { newTypeId } from "./typeid.ts";

/**
 * The role to record with a proposal: the sender's when they send it.
 * @param userId Who.
 * @returns SQL for `reader`, `contributor` or `admin`.
 */
export function proposerRole(userId: string) {
  return sql<ProposerRole>`(SELECT CASE WHEN role IN ('contributor', 'admin') THEN role ELSE 'reader' END FROM auth_user WHERE id = ${userId})`;
}

/** How much someone may send. */
export interface ProposalLimits {
  /** Kinds that count together. */
  kinds: readonly ProposalKind[];
  perDay: number;
  waiting: number;
}

/**
 * Saves a pending proposal only if the person is within their limits. One
 * statement checks and saves, so sending many at once doesn't get past it.
 * Tracking requests count with reports instead (`tracking.ts`).
 * @param db The database.
 * @param input What, about which record, why, by whom and when.
 * @param limits How much they may send.
 * @returns Whether it was saved.
 */
export async function createProposalWithin(
  db: Db,
  input: ProposalInput,
  limits: ProposalLimits,
): Promise<boolean> {
  const since = new Date(Date.parse(input.now) - 86_400_000).toISOString();
  const theirs = sql`proposed_by = ${input.proposedBy}
    AND target_id NOT GLOB 'census_*'
    AND kind IN (SELECT value FROM json_each(${JSON.stringify(limits.kinds)}))`;
  const saved = await sql<{ id: string }>`
    INSERT INTO proposal (id, kind, target_id, changes, base, reason, evidence_url, proposed_by, proposer_role, created_at)
    SELECT ${newTypeId("proposal")}, ${input.kind}, ${input.targetId},
      ${JSON.stringify(input.changes)}, ${JSON.stringify(input.base)}, ${input.reason},
      ${input.evidenceUrl}, ${input.proposedBy}, ${proposerRole(input.proposedBy)}, ${input.now}
    WHERE (SELECT count(*) FROM proposal WHERE ${theirs} AND created_at >= ${since}) < ${limits.perDay}
      AND (SELECT count(*) FROM proposal WHERE ${theirs} AND status = 'pending') < ${limits.waiting}
    RETURNING id
  `.execute(db);
  return saved.rows.length > 0;
}
