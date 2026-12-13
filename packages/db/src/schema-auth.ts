/**
 * Better Auth's tables (migration 0002), split from `schema.ts` for length.
 * Better Auth reads and writes these itself; app code should only need to
 * read them. Dates are ISO 8601 text.
 */
import type { Generated } from "kysely";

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
}

export interface AuthSessionTable {
  id: string;
  expires_at: string;
  token: string;
  created_at: string;
  updated_at: string;
  ip_address: string | null;
  user_agent: string | null;
  user_id: string;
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
