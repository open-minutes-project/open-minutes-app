-- The body whose members also meet as this one, such as a city council sitting
-- as its urban renewal agency. Copied from the legal basis rows, which the
-- site no longer reads (ADR 0024).
ALTER TABLE body ADD COLUMN members_from_body_id TEXT REFERENCES body (id);

UPDATE body
SET members_from_body_id = (
  SELECT l.acts_through_body_id FROM body_legal_basis AS l
  WHERE l.body_id = body.id AND l.acts_through_body_id IS NOT NULL
  ORDER BY l.id
  LIMIT 1
);
