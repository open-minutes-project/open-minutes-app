/**
 * The audit trail (ADR 0012): every change a person makes, and every
 * decision, as an append-only `audit_event`. The public sees corrections by
 * role, never by name.
 */
import type { CompiledQuery } from "kysely";

import type { Db } from "./index.ts";
import { newTypeId } from "./typeid.ts";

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
