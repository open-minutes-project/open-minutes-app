/**
 * The audit trail (ADR 0012): every change a person makes, and every
 * decision, as an append-only `audit_event`. The public sees corrections by
 * role, never by name.
 */
import type { CompiledQuery } from "kysely";

import type { Db } from "./index.ts";
import type { ProposerRole } from "./schema-auth.ts";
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

/** One person-made change, as the public sees it. */
export interface Correction {
  /** A meeting's field, a record's link, or names on a transcript. */
  kind: "field" | "link" | "speakers";
  /** The field, or for a link the kind of record. Empty for speakers. */
  field: string;
  /** The values; for speakers, `after` is how many were named. */
  before: unknown;
  after: unknown;
  /** Whose suggestion an admin approved, or "admin" for their own change. */
  by: ProposerRole;
  note: string | null;
  evidenceUrl: string | null;
  at: string;
}

/**
 * An entry that counts the speakers someone named.
 * @param by Who, by role.
 * @param at When.
 * @returns The entry, with none counted yet.
 */
function speakersNamed(by: ProposerRole, at: string): Correction {
  const nothing = { before: null, note: null, evidenceUrl: null };
  return { kind: "speakers", field: "", after: 0, by, at, ...nothing };
}

/**
 * Lists the corrections people made to a meeting, newest first. Says which
 * role made each, not who (ADR 0012). Names given to speakers are counted,
 * not repeated, since a later correction may have taken one back; and only a
 * meeting's details carry their reason, which was written to be published.
 * @param db The database.
 * @param recordId A TypeID.
 * @returns The corrections.
 */
export async function listCorrections(
  db: Db,
  recordId: string,
): Promise<Correction[]> {
  const rows = await db
    .selectFrom("audit_event as e")
    .leftJoin("proposal as p", "p.id", "e.proposal_id")
    .leftJoin("artifact as a", "a.id", "e.field")
    .select(["e.action", "e.field", "e.before", "e.after", "e.note", "e.at"])
    .select(["e.evidence_url", "e.proposal_id"])
    .select(["p.proposer_role", "a.type"])
    .where("e.target_id", "=", recordId)
    .where("e.action", "in", ["meeting.edit", "record.link", "speaker.name"])
    .orderBy("e.at", "desc")
    .orderBy("e.id", "desc")
    .execute();
  const corrections: Correction[] = [];
  const named = new Map<string, Correction>();
  for (const row of rows) {
    const by = row.proposer_role ?? "admin";
    if (row.action === "speaker.name") {
      // One approval or save names several speakers.
      const key = row.proposal_id ?? row.at;
      const group = named.get(key) ?? speakersNamed(by, row.at);
      if (!named.has(key)) corrections.push(group);
      named.set(key, group);
      group.after = Number(group.after) + 1;
      continue;
    }
    const isLink = row.action === "record.link";
    corrections.push({
      kind: isLink ? "link" : "field",
      field: (isLink ? row.type : row.field) ?? "",
      before: row.before === null ? null : JSON.parse(row.before),
      after: row.after === null ? null : JSON.parse(row.after),
      by,
      note: isLink ? null : row.note,
      evidenceUrl: isLink ? null : row.evidence_url,
      at: row.at,
    });
  }
  return corrections;
}
