/**
 * Kysely table types for roles and contributions (ADR 0012). Part of
 * `schema.ts`, split for length.
 */

export type ProposalKind = "meeting" | "press" | "report";

export type ProposalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "withdrawn"
  | "closed";

/** A change a contributor asks for, or a problem a reader reports. */
export interface ProposalTable {
  id: string;
  kind: ProposalKind;
  /** The record it's about: any TypeID. */
  target_id: string;
  /** JSON object: field → proposed value. Empty for reports. */
  changes: string;
  /** JSON object: the same fields' values when proposed. */
  base: string;
  reason: string;
  evidence_url: string | null;
  status: ProposalStatus;
  proposed_by: string;
  created_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
}

/** One change or decision by a person. Append-only. */
export interface AuditEventTable {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  target_id: string;
  field: string | null;
  /** JSON. */
  before: string | null;
  /** JSON. */
  after: string | null;
  proposal_id: string | null;
  note: string | null;
  evidence_url: string | null;
  at: string;
}

/** A fixed-window counter for one rate limit key. */
export interface RateCounterTable {
  key: string;
  window_start: string;
  count: number;
}
