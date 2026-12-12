/**
 * Kysely table types. Keep in step with the SQL files in `migrations/`: each
 * migration that changes a table updates its interface here.
 */
import type { Generated } from "kysely";

export interface AppMetaTable {
  key: string;
  value: string;
}

/*
 * Better Auth's tables (migration 0002). Better Auth reads and writes these
 * itself; app code should only need to read them. Dates are ISO 8601 text.
 */

export interface AuthUserTable {
  id: string;
  name: string;
  email: string;
  email_verified: Generated<number>;
  image: string | null;
  created_at: string;
  updated_at: string;
  role: Generated<string>;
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

export interface Database {
  app_meta: AppMetaTable;
  auth_user: AuthUserTable;
  auth_session: AuthSessionTable;
  auth_account: AuthAccountTable;
  auth_verification: AuthVerificationTable;
  auth_rate_limit: AuthRateLimitTable;
}
