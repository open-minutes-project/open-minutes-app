/**
 * Kysely table types. Keep in step with the SQL files in `migrations/`: each
 * migration that changes a table updates its interface here.
 */
import type { Generated } from "kysely";

import type {
  AuditEventTable,
  AuthAccountTable,
  AuthDeviceCodeTable,
  AuthOauthClientTable,
  AuthOauthConsentTable,
  AuthOauthRefreshTokenTable,
  AuthRateLimitTable,
  AuthSessionTable,
  AuthTwoFactorTable,
  AuthUserTable,
  AuthVerificationTable,
  ProposalTable,
  RateCounterTable,
} from "./schema-auth.ts";
import type {
  ArtifactRuleTable,
  CountyTable,
  DirectoryTable,
  ZipCountyTable,
} from "./schema-coverage.ts";
import type { EmailSendTable, EmailSubscriptionTable } from "./schema-email.ts";
import type {
  ImportRunTable,
  JobRunTable,
  PluginVersionTable,
  RecordingChannelTable,
  RawPayloadTable,
  SourceBodyTable,
  SourceCacheTable,
  SourceAlertTable,
  SourceTable,
  SourceBackfillTable,
} from "./schema-imports.ts";
import type { LinkCheckTable } from "./schema-links.ts";
import type {
  AgendaItemTable,
  ArtifactTable,
  ArtifactVersionTable,
  ExternalIdentifierTable,
  MatterTable,
  MeetingBodyTable,
  MeetingClosedAuthorityTable,
  MeetingTable,
} from "./schema-meetings.ts";
import type { MembershipTable, PersonTable } from "./schema-people.ts";
import type { PressItemTable, PressLinkTable } from "./schema-press.ts";
import type {
  DocumentOfficialTable,
  CaptionCheckTable,
  TranscriptionJobTable,
  TranscriptionWorkerTable,
  TranscriptSpeakerTable,
  TranscriptTable,
  VideoBackfillTable,
} from "./schema-transcripts.ts";

export type * from "./schema-auth.ts";
export type * from "./schema-coverage.ts";
export type * from "./schema-email.ts";
export type * from "./schema-meetings.ts";
export type * from "./schema-imports.ts";
export type * from "./schema-links.ts";
export type * from "./schema-people.ts";
export type * from "./schema-press.ts";
export type * from "./schema-transcripts.ts";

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
  | "state"
  | "county"
  /** Any municipality: city, town, village or borough. */
  | "city"
  | "township"
  | "school_district"
  | "special_district"
  /** A regional jurisdiction, such as a council of governments. */
  | "regional"
  | "tribal";

/** A jurisdiction with authority over a division. */
export interface JurisdictionTable {
  id: string;
  division_id: string;
  name: string;
  classification: JurisdictionClassification;
  /** IANA zone of the jurisdiction's seat, e.g. `America/Chicago`. */
  time_zone: string;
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

export type SearchEntryKind = "meeting" | "agenda_item" | "artifact";

/** Maps an indexed record to its `search_index` rowid. Filled by triggers. */
export interface SearchEntryTable {
  id: Generated<number>;
  record_id: string;
  kind: SearchEntryKind;
  meeting_id: string;
}

/** FTS5 table; `rowid` is `search_entry.id`. Filled by triggers. */
export interface SearchIndexTable {
  rowid: number;
  title: string;
  body: string | null;
}

export interface Database {
  agenda_item: AgendaItemTable;
  app_meta: AppMetaTable;
  artifact: ArtifactTable;
  artifact_rule: ArtifactRuleTable;
  artifact_version: ArtifactVersionTable;
  audit_event: AuditEventTable;
  auth_user: AuthUserTable;
  auth_session: AuthSessionTable;
  auth_two_factor: AuthTwoFactorTable;
  auth_account: AuthAccountTable;
  auth_device_code: AuthDeviceCodeTable;
  auth_oauth_client: AuthOauthClientTable;
  auth_oauth_consent: AuthOauthConsentTable;
  auth_oauth_refresh_token: AuthOauthRefreshTokenTable;
  auth_verification: AuthVerificationTable;
  auth_rate_limit: AuthRateLimitTable;
  body: BodyTable;
  body_legal_basis: BodyLegalBasisTable;
  body_other_name: BodyOtherNameTable;
  body_relation: BodyRelationTable;
  caption_check: CaptionCheckTable;
  county: CountyTable;
  division: DivisionTable;
  email_send: EmailSendTable;
  email_subscription: EmailSubscriptionTable;
  external_identifier: ExternalIdentifierTable;
  field_provenance: FieldProvenanceTable;
  import_run: ImportRunTable;
  job_run: JobRunTable;
  jurisdiction: JurisdictionTable;
  jurisdiction_directory: DirectoryTable;
  legal_authority: LegalAuthorityTable;
  link_check: LinkCheckTable;
  matter: MatterTable;
  meeting: MeetingTable;
  meeting_body: MeetingBodyTable;
  meeting_closed_authority: MeetingClosedAuthorityTable;
  membership: MembershipTable;
  person: PersonTable;
  plugin_version: PluginVersionTable;
  recording_channel: RecordingChannelTable;
  press_item: PressItemTable;
  press_link: PressLinkTable;
  proposal: ProposalTable;
  rate_counter: RateCounterTable;
  raw_payload: RawPayloadTable;
  search_entry: SearchEntryTable;
  search_index: SearchIndexTable;
  source: SourceTable;
  source_alert: SourceAlertTable;
  source_backfill: SourceBackfillTable;
  source_body: SourceBodyTable;
  source_cache: SourceCacheTable;
  transcript: TranscriptTable;
  transcript_speaker: TranscriptSpeakerTable;
  document_official: DocumentOfficialTable;
  transcription_job: TranscriptionJobTable;
  transcription_worker: TranscriptionWorkerTable;
  video_backfill: VideoBackfillTable;
  zip_county: ZipCountyTable;
}
