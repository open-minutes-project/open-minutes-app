-- Accounts without an email address (ADR 0026) can sign in with a recovery
-- code. One row per person: making a new code replaces the old one.
CREATE TABLE auth_recovery_code (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
  -- SHA-256, hex. The code has 125 random bits, so it needs no slow hash, and
  -- it isn't mixed with a secret whose rotation would lock people out.
  code_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  -- When the person showed they had saved this code; null until then.
  confirmed_at TEXT,
  -- When they first saved any code. Kept when the code is replaced, so an
  -- account in use is never mistaken for an abandoned sign-up.
  first_confirmed_at TEXT
) STRICT;

-- Only admins' sessions keep an address and browser from now on.
UPDATE auth_session SET ip_address = NULL, user_agent = NULL
WHERE user_id IN (SELECT id FROM auth_user WHERE role <> 'admin');
