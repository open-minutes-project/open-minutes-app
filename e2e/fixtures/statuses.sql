-- Past meetings that weren't simply held, and an earlier year to choose.
-- Applied to the local database before end-to-end tests only.
INSERT OR IGNORE INTO meeting (id, title, status, start_at, time_zone) VALUES
  ('meeting_01mayvkdtffqxbr6twtqj0dx41', 'Work Session', 'scheduled', '2026-11-04T02:00:00Z', 'America/Los_Angeles'),
  ('meeting_01mayvkdtffqxbr6twtqj0dx42', 'Budget Hearing', 'cancelled', '2026-10-07T01:00:00Z', 'America/Los_Angeles');
-- Only its date is known.
INSERT OR IGNORE INTO meeting (id, title, status, start_at, start_time_unknown, time_zone) VALUES
  ('meeting_01mayvkdtffqxbr6twtqj0dx43', 'Goal Setting', 'held', '2025-10-07T07:00:00Z', 1, 'America/Los_Angeles');
INSERT OR IGNORE INTO meeting_body (meeting_id, body_id, position) VALUES
  ('meeting_01mayvkdtffqxbr6twtqj0dx41', 'body_01m9nvzyrnf25txmv53yycr8b6', 0),
  ('meeting_01mayvkdtffqxbr6twtqj0dx42', 'body_01m9nvzyrnf25txmv53yycr8b6', 0),
  ('meeting_01mayvkdtffqxbr6twtqj0dx43', 'body_01m9nvzyrnf25txmv53yycr8b6', 0);
-- A body with meetings ahead: the soonest cancelled, the last closed to the
-- public. It also met twice in one day.
INSERT OR IGNORE INTO meeting (id, title, status, start_at, time_zone, closed) VALUES
  ('meeting_01mayvkdtffqxbr6twtqj0dx51', 'Work Session', 'cancelled', '2036-03-03T18:00:00Z', 'America/Los_Angeles', 0),
  ('meeting_01mayvkdtffqxbr6twtqj0dx52', 'Budget Vote', 'scheduled', '2036-03-10T17:00:00Z', 'America/Los_Angeles', 0),
  ('meeting_01mayvkdtffqxbr6twtqj0dx53', 'Private Session', 'scheduled', '2036-03-17T17:00:00Z', 'America/Los_Angeles', 1),
  ('meeting_01mayvkdtffqxbr6twtqj0dx54', 'Morning Hearing', 'held', '2026-11-04T17:00:00Z', 'America/Los_Angeles', 0),
  ('meeting_01mayvkdtffqxbr6twtqj0dx55', 'Evening Hearing', 'held', '2026-11-05T02:00:00Z', 'America/Los_Angeles', 0);
INSERT OR IGNORE INTO meeting_body (meeting_id, body_id, position) VALUES
  ('meeting_01mayvkdtffqxbr6twtqj0dx51', 'body_01kcfedjcsebarhwb31asygras', 0),
  ('meeting_01mayvkdtffqxbr6twtqj0dx52', 'body_01kcfedjcsebarhwb31asygras', 0),
  ('meeting_01mayvkdtffqxbr6twtqj0dx53', 'body_01kcfedjcsebarhwb31asygras', 0),
  ('meeting_01mayvkdtffqxbr6twtqj0dx54', 'body_01kcfedjcsebarhwb31asygras', 0),
  ('meeting_01mayvkdtffqxbr6twtqj0dx55', 'body_01kcfedjcsebarhwb31asygras', 0);
