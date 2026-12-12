/**
 * Kysely table types for artifact rules (migration 0008). Part of
 * `schema.ts`, split for length.
 */
import type { Generated } from "kysely";

import type { JurisdictionClassification } from "./schema.ts";

export type ArtifactRuleLevel = "required" | "expected" | "voluntary";

/** Which artifacts a meeting should have, by when, and why (ADR 0009). */
export interface ArtifactRuleTable {
  id: Generated<number>;
  /** Set for a rule covering every body with a legal basis in a division. */
  division_id: string | null;
  /** Set for a rule covering one body. */
  body_id: string | null;
  jurisdiction_classification: JurisdictionClassification | null;
  /** JSON array of artifact types; any one meets the rule. */
  artifact_types: string;
  level: ArtifactRuleLevel;
  /** Days after the meeting starts; 0 means before it. */
  due_days: number | null;
  online: Generated<number>;
  legal_authority_id: string | null;
  evidence_url: string | null;
  note: string | null;
  valid_from: string | null;
  valid_to: string | null;
}
