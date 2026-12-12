/**
 * Kysely table types. Keep in step with the SQL files in `migrations/`: each
 * migration that changes a table updates its interface here.
 */
import type { Generated } from "kysely";

export interface AppMetaTable {
  key: string;
  value: string;
}

/** A geographic area, keyed by its OCD division ID. */
export interface DivisionTable {
  id: string;
  parent_id: string | null;
  name: string;
  census_geoid: string | null;
}

export type JurisdictionClassification =
  | "county"
  | "city"
  | "school_district"
  | "special_district";

/** A government with authority over a division. */
export interface JurisdictionTable {
  id: string;
  division_id: string;
  name: string;
  classification: JurisdictionClassification;
  description: string | null;
  url: string | null;
  /** ISO 8601 date, possibly partial (`"1990"`). */
  founding_date: string | null;
  dissolution_date: string | null;
  /** JSON object keyed by plugin ID. */
  extras: Generated<string>;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

export type BodyClassification =
  | "council"
  | "board"
  | "commission"
  | "committee"
  | "subcommittee";

/** A group that holds meetings under open meeting law. */
export interface BodyTable {
  id: string;
  jurisdiction_id: string;
  parent_id: string | null;
  name: string;
  classification: BodyClassification;
  description: string | null;
  url: string | null;
  founding_date: string | null;
  dissolution_date: string | null;
  extras: Generated<string>;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

/** A former or alternate name of a body. */
export interface BodyOtherNameTable {
  id: Generated<number>;
  body_id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  note: string | null;
}

export type BodyRelationKind = "succeeded_by" | "merged_into";

/** `body_id` was succeeded by, or merged into, `other_body_id`. */
export interface BodyRelationTable {
  body_id: string;
  kind: BodyRelationKind;
  other_body_id: string;
  date: string | null;
  note: string | null;
}

export type LegalAuthorityKind =
  | "open_meetings_act"
  | "executive_session"
  | "enabling"
  | "recording"
  | "retention";

/** A citable provision of law. */
export interface LegalAuthorityTable {
  id: string;
  division_id: string;
  citation: string;
  label: string;
  kind: LegalAuthorityKind;
  source_url: string | null;
  effective_from: string | null;
  effective_to: string | null;
  amended_by: string | null;
}

export type SubjectKind =
  | "governing_body"
  | "advisory_body"
  | "subcommittee"
  | "acting_body"
  | "declared";

/** One reason a body is subject to open meeting law. */
export interface BodyLegalBasisTable {
  id: Generated<number>;
  body_id: string;
  subject_kind: SubjectKind;
  legal_authority_id: string | null;
  acts_through_body_id: string | null;
  valid_from: string | null;
  valid_to: string | null;
  evidence_url: string | null;
  note: string | null;
  verified_at: string | null;
}

export type SetBy = "plugin" | "user" | "moderator";

/** Who set one field of one record, when not its owning source. */
export interface FieldProvenanceTable {
  record_id: string;
  field: string;
  set_by: SetBy;
  setter_id: string;
  set_at: Generated<string>;
  /** 1 when a human edit protects the field from imports. */
  locked: Generated<number>;
  /** JSON of the value an import skipped because the field was locked. */
  pending_value: string | null;
  pending_at: string | null;
}

export interface Database {
  app_meta: AppMetaTable;
  body: BodyTable;
  body_legal_basis: BodyLegalBasisTable;
  body_other_name: BodyOtherNameTable;
  body_relation: BodyRelationTable;
  division: DivisionTable;
  field_provenance: FieldProvenanceTable;
  jurisdiction: JurisdictionTable;
  legal_authority: LegalAuthorityTable;
}
