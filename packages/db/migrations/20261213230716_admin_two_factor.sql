-- A second factor for admins' password sign-in (ADR 0012): Better Auth's
-- twoFactor plugin, with our table and column names (ADR 0007). Generated
-- with getMigrations(), then made STRICT.
ALTER TABLE auth_user ADD COLUMN two_factor_enabled INTEGER DEFAULT 0;

CREATE TABLE auth_two_factor (
  id TEXT PRIMARY KEY NOT NULL,
  -- Encrypted with BETTER_AUTH_SECRET.
  secret TEXT NOT NULL,
  -- Encrypted, one-time recovery codes.
  backup_codes TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
  -- 0 until the first code is checked.
  verified INTEGER,
  failed_verification_count INTEGER,
  -- ISO 8601: no codes are checked until then, after too many wrong ones.
  locked_until TEXT
) STRICT;

CREATE INDEX auth_two_factor_secret_idx ON auth_two_factor (secret);

CREATE INDEX auth_two_factor_user_id_idx ON auth_two_factor (user_id);
