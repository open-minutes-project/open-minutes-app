-- auth device code
-- Better Auth's device authorization plugin: one-time codes for enrolling a
-- transcription worker. Its columns follow our schema naming (ADR 0007).
CREATE TABLE auth_device_code (
  id TEXT PRIMARY KEY NOT NULL,
  device_code TEXT NOT NULL,
  user_code TEXT NOT NULL,
  user_id TEXT,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL,
  last_polled_at TEXT,
  polling_interval INTEGER,
  client_id TEXT,
  scope TEXT
) STRICT;

CREATE UNIQUE INDEX auth_device_code_device_code_uidx
  ON auth_device_code (device_code);
CREATE UNIQUE INDEX auth_device_code_user_code_uidx
  ON auth_device_code (user_code);
