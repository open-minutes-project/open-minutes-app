-- The public bodies an account keeps as favorites. What someone follows can
-- hint at where they live, so this holds only the pair: no date, and no rowid,
-- which would keep the order they were added in.
CREATE TABLE favorite_body (
  user_id TEXT NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
  body_id TEXT NOT NULL REFERENCES body (id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, body_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX favorite_body_body ON favorite_body (body_id);
