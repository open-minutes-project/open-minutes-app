-- Two things plugins did for one body each now happen on the host, for every
-- plugin (docs/research/us-wide-standardization.md, phase 2).
--
-- Title rules: some platforms file one body's meetings under another (NCSD's
-- budget committee under the board). Each rule routes meetings whose title
-- contains its text to a body, or skips them when bodyId is null; the first
-- match wins over the plugin's body identifiers. JSON array of
-- {"titleIncludes": "…", "bodyId": "body_…" | null}.
ALTER TABLE source ADD COLUMN title_rules TEXT NOT NULL DEFAULT '[]' CHECK (
  json_valid(title_rules) AND json_type(title_rules) = 'array'
);

-- Recording channels: where a body posts its meeting recordings when its
-- meeting platform doesn't link them. After each import cron, the ingest
-- Worker matches the channel's recent uploads to the body's meetings by date
-- and adds a linked `video` artifact (video is never stored).
CREATE TABLE recording_channel (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'recording_channel_[0-7]*'),
  body_id TEXT NOT NULL REFERENCES body (id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('youtube')),
  -- YouTube: the channel ID, UC….
  channel_id TEXT NOT NULL,
  -- Text every recording's title contains, any case.
  title_includes TEXT NOT NULL,
  -- Only meetings this recent are matched: the feed holds the newest uploads.
  lookback_days INTEGER NOT NULL DEFAULT 60 CHECK (lookback_days > 0),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  last_checked_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (body_id, platform, channel_id)
) STRICT;

-- NCSD: the board's channel (the BoardBook plugin's fixture used it, though
-- the live source never set it), and the source's former bodyRules: budget
-- committee meetings went to an unmapped code, so were skipped. Matching
-- covers the feed's newest uploads; older ones are #79's backfill.
INSERT INTO recording_channel (id, body_id, platform, channel_id, title_includes)
VALUES (
  'recording_channel_01m9rdek7teqzt9pj6b5pz891g',
  'body_01m9nvzyrnf25txmvrys5agerp',
  'youtube',
  'UCzbqv6ZzSAwdI9zaydC1NuQ',
  'Board Meeting'
);

UPDATE source
SET
  title_rules = '[{"titleIncludes":"Budget Committee","bodyId":null}]',
  config = json_remove(config, '$.bodyRules', '$.youtube')
WHERE id = 'source_01m9p2hwsne5tapcn1z89ns28e';
