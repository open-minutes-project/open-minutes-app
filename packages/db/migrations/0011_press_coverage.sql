-- Press coverage (issue #33). News articles linked by hand to the meetings,
-- agenda items, bodies and people they cover. Kept apart from artifacts, since
-- an article isn't a government record, and linked, never copied: a press item
-- holds metadata and links, not article text (PLAN.md, Data Model).

-- One news article.
CREATE TABLE press_item (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'press_item_[0-7]*'),
  -- The article on the publisher's site. One item per article.
  url TEXT NOT NULL UNIQUE CHECK (url GLOB 'http*://*'),
  headline TEXT NOT NULL CHECK (headline <> ''),
  -- The publication, such as "Oregon City News".
  outlet TEXT NOT NULL CHECK (outlet <> ''),
  -- The byline, as printed; null when there isn't one.
  author TEXT,
  -- ISO 8601 date (YYYY-MM-DD).
  published_on TEXT NOT NULL CHECK (published_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- A copy in an archive, such as the Internet Archive, for when the
  -- publisher's link breaks or the article goes behind a paywall.
  archive_url TEXT CHECK (archive_url IS NULL OR archive_url GLOB 'http*://*'),
  -- The admin who added it.
  added_by TEXT NOT NULL REFERENCES auth_user (id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX press_item_published ON press_item (published_on);

-- Connects a press item to one meeting, agenda item, body or person. An item
-- has one link per record it covers.
CREATE TABLE press_link (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'press_link_[0-7]*'),
  press_item_id TEXT NOT NULL REFERENCES press_item (id) ON DELETE CASCADE,
  meeting_id TEXT REFERENCES meeting (id),
  agenda_item_id TEXT REFERENCES agenda_item (id),
  body_id TEXT REFERENCES body (id),
  person_id TEXT REFERENCES person (id),
  -- The admin who added the link, and when.
  added_by TEXT NOT NULL REFERENCES auth_user (id),
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  -- Exactly one target.
  CHECK (
    (meeting_id IS NOT NULL)
    + (agenda_item_id IS NOT NULL)
    + (body_id IS NOT NULL)
    + (person_id IS NOT NULL) = 1
  )
) STRICT;

CREATE UNIQUE INDEX press_link_meeting ON press_link (meeting_id, press_item_id)
WHERE meeting_id IS NOT NULL;

CREATE UNIQUE INDEX press_link_agenda_item ON press_link (
  agenda_item_id, press_item_id
)
WHERE agenda_item_id IS NOT NULL;

CREATE UNIQUE INDEX press_link_body ON press_link (body_id, press_item_id)
WHERE body_id IS NOT NULL;

CREATE UNIQUE INDEX press_link_person ON press_link (person_id, press_item_id)
WHERE person_id IS NOT NULL;

CREATE INDEX press_link_item ON press_link (press_item_id);
