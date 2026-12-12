-- Full-text search (issue #22) over meeting titles, agenda item text and
-- document (artifact) titles. Triggers keep the index in step with every
-- insert, update and delete, so imports need no extra step.

-- One row per indexed record. Its integer id is the FTS rowid, so a record's
-- index entry is found by key instead of by scanning the index.
CREATE TABLE search_entry (
  id INTEGER PRIMARY KEY,
  record_id TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('meeting', 'agenda_item', 'artifact')),
  meeting_id TEXT NOT NULL
) STRICT;

CREATE INDEX search_entry_meeting ON search_entry (meeting_id);

-- `title` is a meeting's or document's title, or an agenda item's title;
-- `body` is an agenda item's description. Porter stemming matches "amend"
-- with "amendment"; remove_diacritics folds accents.
CREATE VIRTUAL TABLE search_index USING fts5 (
  title,
  body,
  tokenize = 'porter unicode61 remove_diacritics 2'
);

INSERT INTO search_entry (record_id, kind, meeting_id)
SELECT id, 'meeting', id FROM meeting;

INSERT INTO search_entry (record_id, kind, meeting_id)
SELECT id, 'agenda_item', meeting_id FROM agenda_item;

INSERT INTO search_entry (record_id, kind, meeting_id)
SELECT id, 'artifact', meeting_id FROM artifact WHERE title IS NOT NULL;

INSERT INTO search_index (rowid, title, body)
SELECT e.id, m.title, NULL
FROM search_entry AS e INNER JOIN meeting AS m ON m.id = e.record_id;

INSERT INTO search_index (rowid, title, body)
SELECT e.id, a.title, a.description
FROM search_entry AS e INNER JOIN agenda_item AS a ON a.id = e.record_id;

INSERT INTO search_index (rowid, title, body)
SELECT e.id, a.title, NULL
FROM search_entry AS e INNER JOIN artifact AS a ON a.id = e.record_id;

-- Meetings.
CREATE TRIGGER meeting_search_insert AFTER INSERT ON meeting
BEGIN
  INSERT INTO search_entry (record_id, kind, meeting_id)
  VALUES (NEW.id, 'meeting', NEW.id);
  INSERT INTO search_index (rowid, title, body)
  VALUES ((SELECT id FROM search_entry WHERE record_id = NEW.id), NEW.title, NULL);
END;

CREATE TRIGGER meeting_search_update AFTER UPDATE OF title ON meeting
BEGIN
  DELETE FROM search_index
  WHERE rowid = (SELECT id FROM search_entry WHERE record_id = OLD.id);
  INSERT INTO search_index (rowid, title, body)
  VALUES ((SELECT id FROM search_entry WHERE record_id = NEW.id), NEW.title, NULL);
END;

CREATE TRIGGER meeting_search_delete AFTER DELETE ON meeting
BEGIN
  DELETE FROM search_index
  WHERE rowid = (SELECT id FROM search_entry WHERE record_id = OLD.id);
  DELETE FROM search_entry WHERE record_id = OLD.id;
END;

-- Agenda items.
CREATE TRIGGER agenda_item_search_insert AFTER INSERT ON agenda_item
BEGIN
  INSERT INTO search_entry (record_id, kind, meeting_id)
  VALUES (NEW.id, 'agenda_item', NEW.meeting_id);
  INSERT INTO search_index (rowid, title, body)
  VALUES ((SELECT id FROM search_entry WHERE record_id = NEW.id), NEW.title, NEW.description);
END;

CREATE TRIGGER agenda_item_search_update
AFTER UPDATE OF title, description, meeting_id ON agenda_item
BEGIN
  UPDATE search_entry SET meeting_id = NEW.meeting_id WHERE record_id = OLD.id;
  DELETE FROM search_index
  WHERE rowid = (SELECT id FROM search_entry WHERE record_id = OLD.id);
  INSERT INTO search_index (rowid, title, body)
  VALUES (
    (SELECT id FROM search_entry WHERE record_id = NEW.id),
    NEW.title,
    NEW.description
  );
END;

CREATE TRIGGER agenda_item_search_delete AFTER DELETE ON agenda_item
BEGIN
  DELETE FROM search_index
  WHERE rowid = (SELECT id FROM search_entry WHERE record_id = OLD.id);
  DELETE FROM search_entry WHERE record_id = OLD.id;
END;

-- Documents. Untitled ones have nothing to match, so they aren't indexed.
CREATE TRIGGER artifact_search_insert AFTER INSERT ON artifact
WHEN NEW.title IS NOT NULL
BEGIN
  INSERT INTO search_entry (record_id, kind, meeting_id)
  VALUES (NEW.id, 'artifact', NEW.meeting_id);
  INSERT INTO search_index (rowid, title, body)
  VALUES ((SELECT id FROM search_entry WHERE record_id = NEW.id), NEW.title, NULL);
END;

CREATE TRIGGER artifact_search_update
AFTER UPDATE OF title, meeting_id ON artifact
BEGIN
  DELETE FROM search_index
  WHERE rowid = (SELECT id FROM search_entry WHERE record_id = OLD.id);
  DELETE FROM search_entry WHERE record_id = OLD.id;
  INSERT INTO search_entry (record_id, kind, meeting_id)
  SELECT NEW.id, 'artifact', NEW.meeting_id WHERE NEW.title IS NOT NULL;
  INSERT INTO search_index (rowid, title, body)
  SELECT id, NEW.title, NULL FROM search_entry WHERE record_id = NEW.id;
END;

CREATE TRIGGER artifact_search_delete AFTER DELETE ON artifact
BEGIN
  DELETE FROM search_index
  WHERE rowid = (SELECT id FROM search_entry WHERE record_id = OLD.id);
  DELETE FROM search_entry WHERE record_id = OLD.id;
END;
