/**
 * Better Auth's tables (migration 0002), and the tables for what signed-in
 * people do (ADR 0012): proposals, the audit trail and rate limits. Split
 * from `schema.ts` for length. Better Auth reads and writes its own tables;
 * app code writes only the columns it added. Dates are ISO 8601 text.
 */
import type { Generated } from "kysely";

import type { ArtifactType } from "./schema-meetings.ts";

export interface AuthUserTable {
  id: string;
  name: string;
  email: string;
  email_verified: Generated<number>;
  image: string | null;
  created_at: string;
  updated_at: string;
  role: Generated<string>;
  /** Set by an admin; a suspended person can't sign in or propose. */
  suspended_at: string | null;
  suspended_reason: string | null;
  /** A reader's request to become a contributor, in their words. */
  contributor_request: string | null;
  contributor_requested_at: string | null;
  /** 1 to email a contributor when their proposal is decided. */
  notify_decisions: Generated<number>;
  /** 1 once an admin has turned on a second factor. */
  two_factor_enabled: Generated<number | null>;
  /** Set when the person deleted their account but its row had to stay. */
  deleted_at: Generated<string | null>;
}

/** One deleted account, by ID alone, so a restored backup can't undo it. */
export interface AccountDeletionTable {
  account_id: string;
  deleted_at: string;
}

/** An admin's TOTP secret and backup codes, encrypted by Better Auth. */
export interface AuthTwoFactorTable {
  id: string;
  secret: string;
  backup_codes: string;
  user_id: string;
  verified: number | null;
  failed_verification_count: number | null;
  locked_until: string | null;
}

/** A discoverable credential for signing in. */
export interface AuthPasskeyTable {
  id: string;
  name: string | null;
  public_key: string;
  user_id: string;
  credential_id: string;
  counter: number;
  device_type: string;
  backed_up: number;
  transports: string | null;
  created_at: string | null;
  aaguid: string | null;
}

/** The one recovery code an account without a password can use (ADR 0026). */
export interface AuthRecoveryCodeTable {
  user_id: string;
  /** SHA-256, hex. */
  code_hash: string;
  created_at: string;
  /** When the person showed they had saved this code. */
  confirmed_at: string | null;
  /** When they first saved any code; survives making a new one. */
  first_confirmed_at: string | null;
}

export interface AuthSessionTable {
  id: string;
  expires_at: string;
  token: string;
  created_at: string;
  updated_at: string;
  /** Kept for admins only (ADR 0026), as is the browser. */
  ip_address: string | null;
  user_agent: string | null;
  user_id: string;
  /** When it last passed a second factor (ADR 0024). */
  mfa_verified_at: Generated<string | null>;
}

export interface AuthAccountTable {
  id: string;
  account_id: string;
  provider_id: string;
  user_id: string;
  access_token: string | null;
  refresh_token: string | null;
  id_token: string | null;
  access_token_expires_at: string | null;
  refresh_token_expires_at: string | null;
  scope: string | null;
  password: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthVerificationTable {
  id: string;
  identifier: string;
  value: string;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface AuthRateLimitTable {
  id: string;
  key: string;
  count: number;
  last_request: number;
}

/** A one-time Better Auth device-authorization request. */
export interface AuthDeviceCodeTable {
  id: string;
  device_code: string;
  user_code: string;
  user_id: string | null;
  expires_at: string;
  status: string;
  last_polled_at: string | null;
  polling_interval: number | null;
  client_id: string | null;
  scope: string | null;
}

/** An app that has signed in to the admin MCP server (columns we read). */
export interface AuthOauthClientTable {
  id: string;
  /** For most clients, the address of the document that describes them. */
  client_id: string;
  name: string | null;
  uri: string | null;
}

/** An admin's approval of one client; deleting it disconnects the client. */
export interface AuthOauthConsentTable {
  id: string;
  client_id: string;
  user_id: string | null;
  /** JSON list of what the admin allowed. */
  scopes: string;
  created_at: string;
  updated_at: string;
}

/** A public body an account keeps as a favorite. Private to its owner. */
export interface FavoriteBodyTable {
  user_id: string;
  body_id: string;
}

/** A search an account keeps. Private to its owner. */
export interface SavedSearchTable {
  id: string;
  user_id: string;
  query: string;
  jurisdiction_id: string | null;
  body_id: string | null;
  artifact_type: ArtifactType | null;
  transcript: "yes" | "no" | null;
  /** The words in lower case and the filters, unique in an account. */
  search_key: string;
}

/** A client's refresh token, hashed (columns we read). */
export interface AuthOauthRefreshTokenTable {
  id: string;
  client_id: string;
  user_id: string;
  created_at: string;
}

export type ProposalKind =
  | "meeting"
  | "press"
  | "report"
  | "record"
  | "channel"
  | "place"
  | "speakers"
  | "link";

/** The role someone sent a proposal with. */
export type ProposerRole = "reader" | "contributor" | "admin";

export type ProposalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "withdrawn"
  | "closed";

/** A change a contributor asks for, or a problem a reader reports. */
export interface ProposalTable {
  decision_event_id: Generated<string | null>;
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
  /** Their role when they sent it (ADR 0028). */
  proposer_role: Generated<ProposerRole>;
  created_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
}

export type McpPlanStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "cancelled"
  | "stale"
  | "running"
  | "succeeded"
  | "failed";

/** A change an MCP client asked for, and its approval (ADR 0025). */
export interface McpPlanTable {
  id: string;
  client_id: string;
  user_id: string;
  /** JSON list of `{ tool, input }`. */
  steps: string;
  digest: string;
  /** JSON list of what the approval page shows. */
  preview: string;
  status: Generated<McpPlanStatus>;
  created_at: string;
  expires_at: string;
  decided_by: string | null;
  decided_at: string | null;
  finished_at: string | null;
  /** JSON list of each step's outcome. */
  results: string | null;
}

/** A meeting, or a moment in one, that an account saved. Private to its owner. */
export interface SavedItemTable {
  user_id: string;
  /** Not a foreign key: a saved item outlives its meeting. */
  meeting_id: string;
  /** The transcript's artifact, or empty for the meeting itself. */
  artifact_id: string;
  start_ms: number;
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
