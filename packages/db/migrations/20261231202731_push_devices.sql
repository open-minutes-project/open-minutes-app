-- Devices that get browser notifications about their owner's favorites (#335).
-- An endpoint is an address that reaches one browser, so treat it as a secret.
CREATE TABLE push_device (
  -- A random UUID, which the device keeps in a cookie.
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
  -- The address, and the keys that encrypt messages to the browser (RFC 8291).
  endpoint TEXT NOT NULL UNIQUE CHECK (endpoint GLOB 'https://*'),
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  -- A date without a time, for its owner to tell devices apart.
  added_on TEXT NOT NULL CHECK (length(added_on) = 10),
  -- The latest local date with a notification, and how many it had.
  sent_day TEXT NOT NULL DEFAULT '',
  sent_count INTEGER NOT NULL DEFAULT 0
) STRICT, WITHOUT ROWID;

CREATE INDEX push_device_user ON push_device (user_id);

-- News that waits because a device had its day's notifications: only since
-- when, for each time zone, never what the news is.
CREATE TABLE push_held (
  device_id TEXT NOT NULL REFERENCES push_device (id) ON DELETE CASCADE,
  time_zone TEXT NOT NULL,
  since TEXT NOT NULL,
  PRIMARY KEY (device_id, time_zone)
) STRICT, WITHOUT ROWID;

-- How many notifications went out each day (UTC), for admins.
CREATE TABLE push_total (
  day TEXT PRIMARY KEY NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0
) STRICT, WITHOUT ROWID;
