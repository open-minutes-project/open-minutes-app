-- Admin access depends on how a session was authenticated (ADR 0024), and
-- MCP clients' changes wait for an admin's approval (ADR 0025).

-- When this session last passed a second factor; null for a password alone.
ALTER TABLE auth_session ADD COLUMN mfa_verified_at TEXT;

-- One change, or a small batch, an MCP client asked for. An admin approves
-- the exact steps, once, before anything runs.
CREATE TABLE mcp_plan (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'mcp_plan_[0-7]*'),
  client_id TEXT NOT NULL,
  -- The admin whose connection asked.
  user_id TEXT NOT NULL REFERENCES auth_user (id),
  -- JSON list of { tool, input }, never changed after it's written.
  steps TEXT NOT NULL CHECK (
    json_valid(steps)
    AND json_type(steps) = 'array'
  ),
  -- SHA-256 of `steps` and the versions they were planned against.
  digest TEXT NOT NULL,
  -- JSON: what the approval page shows for each step.
  preview TEXT NOT NULL CHECK (
    json_valid(preview)
    AND json_type(preview) = 'array'
  ),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN (
      'pending',
      'approved',
      'rejected',
      'cancelled',
      'stale',
      'running',
      'succeeded',
      'failed'
    )
  ),
  created_at TEXT NOT NULL,
  -- Unanswered or unused by then, it can't be approved or run.
  expires_at TEXT NOT NULL,
  decided_by TEXT REFERENCES auth_user (id),
  decided_at TEXT,
  finished_at TEXT,
  -- JSON list of each step's outcome, returned again if the client retries.
  results TEXT CHECK (
    results IS NULL
    OR json_valid(results)
  )
) STRICT;

CREATE INDEX mcp_plan_status ON mcp_plan (status, created_at);

CREATE INDEX mcp_plan_user ON mcp_plan (user_id, client_id, status);

-- Connections made before access was divided could do anything an admin can.
-- They end here; an app that reconnects gets read-only access unless the
-- admin allows more. Known apps go too, since they're recorded with the old
-- scope; each is read again from its published document.
DELETE FROM auth_oauth_refresh_token;

DELETE FROM auth_oauth_consent;

DELETE FROM auth_oauth_client;
