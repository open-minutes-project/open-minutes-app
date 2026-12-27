-- Sign-in for the admin MCP server (ADR 0019): Better Auth's OAuth server and
-- signing keys. Generated from `mcpAuthOptions()` in packages/auth, then made
-- STRICT like the other auth tables (ADR 0007). JSON lists are TEXT. The app
-- issues signed tokens, so auth_oauth_access_token stays empty.

CREATE TABLE auth_jwks (
  id TEXT PRIMARY KEY NOT NULL,
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  alg TEXT,
  crv TEXT
) STRICT;

CREATE TABLE auth_oauth_client (
  id TEXT PRIMARY KEY NOT NULL,
  client_id TEXT NOT NULL UNIQUE,
  client_secret TEXT,
  client_discovery_id TEXT,
  disabled INTEGER,
  skip_consent INTEGER,
  enable_end_session INTEGER,
  subject_type TEXT,
  scopes TEXT,
  client_credentials_scopes TEXT,
  user_id TEXT REFERENCES auth_user (id) ON DELETE CASCADE,
  created_at TEXT,
  updated_at TEXT,
  name TEXT,
  uri TEXT,
  icon TEXT,
  contacts TEXT,
  tos TEXT,
  policy TEXT,
  software_id TEXT,
  software_version TEXT,
  software_statement TEXT,
  redirect_uris TEXT NOT NULL,
  post_logout_redirect_uris TEXT,
  backchannel_logout_uri TEXT,
  backchannel_logout_session_required INTEGER,
  token_endpoint_auth_method TEXT,
  application_type TEXT,
  jwks TEXT,
  jwks_uri TEXT,
  grant_types TEXT,
  response_types TEXT,
  require_pkce INTEGER,
  dpop_bound_access_tokens INTEGER,
  reference_id TEXT,
  metadata TEXT
) STRICT;

CREATE TABLE auth_oauth_resource (
  id TEXT PRIMARY KEY NOT NULL,
  identifier TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  access_token_ttl INTEGER,
  refresh_token_ttl INTEGER,
  signing_algorithm TEXT,
  signing_key_id TEXT,
  allowed_scopes TEXT,
  custom_claims TEXT,
  dpop_bound_access_tokens_required INTEGER,
  disabled INTEGER,
  created_at TEXT,
  updated_at TEXT,
  policy_version INTEGER,
  metadata TEXT
) STRICT;

CREATE TABLE auth_oauth_client_resource (
  id TEXT PRIMARY KEY NOT NULL,
  client_id TEXT NOT NULL
    REFERENCES auth_oauth_client (client_id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL
    REFERENCES auth_oauth_resource (identifier) ON DELETE CASCADE,
  metadata TEXT,
  created_at TEXT
) STRICT;

CREATE TABLE auth_oauth_refresh_token (
  id TEXT PRIMARY KEY NOT NULL,
  token TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL
    REFERENCES auth_oauth_client (client_id) ON DELETE CASCADE,
  session_id TEXT REFERENCES auth_session (id) ON DELETE SET NULL,
  user_id TEXT NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
  reference_id TEXT,
  authorization_code_id TEXT,
  resources TEXT,
  requested_user_info_claims TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked TEXT,
  rotated_at TEXT,
  rotation_replay_response TEXT,
  rotation_replay_expires_at TEXT,
  auth_time TEXT,
  confirmation TEXT,
  scopes TEXT NOT NULL
) STRICT;

CREATE TABLE auth_oauth_access_token (
  id TEXT PRIMARY KEY NOT NULL,
  token TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL
    REFERENCES auth_oauth_client (client_id) ON DELETE CASCADE,
  session_id TEXT REFERENCES auth_session (id) ON DELETE SET NULL,
  user_id TEXT REFERENCES auth_user (id) ON DELETE CASCADE,
  reference_id TEXT,
  authorization_code_id TEXT,
  resources TEXT,
  requested_user_info_claims TEXT,
  refresh_id TEXT REFERENCES auth_oauth_refresh_token (id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked TEXT,
  confirmation TEXT,
  scopes TEXT NOT NULL
) STRICT;

CREATE TABLE auth_oauth_consent (
  id TEXT PRIMARY KEY NOT NULL,
  client_id TEXT NOT NULL
    REFERENCES auth_oauth_client (client_id) ON DELETE CASCADE,
  user_id TEXT REFERENCES auth_user (id) ON DELETE CASCADE,
  reference_id TEXT,
  resources TEXT,
  requested_user_info_claims TEXT,
  scopes TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE auth_oauth_client_assertion (
  id TEXT PRIMARY KEY NOT NULL,
  expires_at TEXT NOT NULL
) STRICT;

CREATE INDEX auth_oauth_client_user_id_idx
  ON auth_oauth_client (user_id);
CREATE INDEX auth_oauth_client_resource_client_id_idx
  ON auth_oauth_client_resource (client_id);
CREATE INDEX auth_oauth_client_resource_resource_id_idx
  ON auth_oauth_client_resource (resource_id);
CREATE INDEX auth_oauth_refresh_token_client_id_idx
  ON auth_oauth_refresh_token (client_id);
CREATE INDEX auth_oauth_refresh_token_session_id_idx
  ON auth_oauth_refresh_token (session_id);
CREATE INDEX auth_oauth_refresh_token_user_id_idx
  ON auth_oauth_refresh_token (user_id);
CREATE INDEX auth_oauth_refresh_token_authorization_code_id_idx
  ON auth_oauth_refresh_token (authorization_code_id);
CREATE INDEX auth_oauth_access_token_client_id_idx
  ON auth_oauth_access_token (client_id);
CREATE INDEX auth_oauth_access_token_session_id_idx
  ON auth_oauth_access_token (session_id);
CREATE INDEX auth_oauth_access_token_user_id_idx
  ON auth_oauth_access_token (user_id);
CREATE INDEX auth_oauth_access_token_authorization_code_id_idx
  ON auth_oauth_access_token (authorization_code_id);
CREATE INDEX auth_oauth_access_token_refresh_id_idx
  ON auth_oauth_access_token (refresh_id);
CREATE INDEX auth_oauth_consent_client_id_idx
  ON auth_oauth_consent (client_id);
CREATE INDEX auth_oauth_consent_user_id_idx
  ON auth_oauth_consent (user_id);
CREATE UNIQUE INDEX auth_oauth_client_resource_client_id_resource_id_uidx
  ON auth_oauth_client_resource (client_id, resource_id);
