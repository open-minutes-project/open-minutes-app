-- Key/value settings for the app itself. The walking skeleton reads the site
-- name from here to prove the app can reach D1.
CREATE TABLE app_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
) STRICT;

INSERT INTO app_meta (key, value) VALUES ('site_name', 'Public Meetings');
