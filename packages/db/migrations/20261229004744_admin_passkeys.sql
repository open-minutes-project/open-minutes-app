-- Better Auth stores only the public credential. The authenticator keeps the private key.
CREATE TABLE auth_passkey (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT,
  public_key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  counter INTEGER NOT NULL,
  device_type TEXT NOT NULL,
  backed_up INTEGER NOT NULL,
  transports TEXT,
  created_at TEXT,
  aaguid TEXT
) STRICT;

CREATE INDEX auth_passkey_user_id_idx ON auth_passkey (user_id);
