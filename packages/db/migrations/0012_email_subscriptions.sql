-- Email subscriptions per body (issue #32): no accounts, double opt-in,
-- one-click unsubscribe. Only the address, the body and a few times are kept;
-- unsubscribing deletes the row.
CREATE TABLE email_subscription (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'email_subscription_[0-7]*'),
  -- Lowercased and trimmed before storing.
  email TEXT NOT NULL,
  body_id TEXT NOT NULL REFERENCES body (id) ON DELETE CASCADE,
  -- Random secret in confirm and unsubscribe links.
  token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  -- Null until the subscriber follows the confirmation link.
  confirmed_at TEXT,
  -- When the last confirmation email was sent, to limit repeat sends.
  confirmation_sent_at TEXT,
  UNIQUE (email, body_id)
) STRICT;

CREATE INDEX email_subscription_body ON email_subscription (body_id, confirmed_at);
