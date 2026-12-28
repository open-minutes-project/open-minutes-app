-- The officials and staff each agenda and minutes name with a title, read when
-- the document is checked, for putting names on transcript speakers (ADR 0021).
-- The document itself still isn't kept (ADR 0013), and people it names without
-- an official title are left out.
CREATE TABLE document_official (
  artifact_id TEXT NOT NULL REFERENCES artifact (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (name <> ''),
  -- Such as "Council Vice President".
  title TEXT NOT NULL,
  -- 1 when the document says they ran the meeting.
  presided INTEGER NOT NULL DEFAULT 0 CHECK (presided IN (0, 1)),
  PRIMARY KEY (artifact_id, name)
);
