-- Meetings whose titles repeat their date and body, as sources publish them.
-- Applied to the local database before end-to-end tests only.
INSERT OR IGNORE INTO meeting (id, title, status, start_at, time_zone) VALUES
  ('meeting_01mayvkdtffqxbr6twtqj0dx3d', 'City Council - Dec 01 2026', 'held', '2026-12-02T02:00:00Z', 'America/Los_Angeles'),
  ('meeting_01mayvkdtme07rsbb5dyt3gxhg', 'There will be no City Council meetings December 22-28, 2036', 'cancelled', '2036-12-22T18:00:00Z', 'America/Los_Angeles');
INSERT OR IGNORE INTO meeting_body (meeting_id, body_id, position) VALUES
  ('meeting_01mayvkdtffqxbr6twtqj0dx3d', 'body_01m9nvzyrnf25txmv53yycr8b6', 0),
  ('meeting_01mayvkdtme07rsbb5dyt3gxhg', 'body_01m9nvzyrnf25txmv53yycr8b6', 0);

-- Same-title meetings: two on one day, and one elsewhere that week.
INSERT OR IGNORE INTO meeting (id, title, status, start_at, time_zone, location) VALUES
('meeting_01mazj9dpbfqztrmz4hnq1853g', 'City Council', 'held', '2025-06-10T16:30:00.000Z', 'America/Los_Angeles', 'City Hall'),
('meeting_01mazj9dpbfqztrmz4hnq1853h', 'City Council', 'held', '2025-06-11T01:00:00.000Z', 'America/Los_Angeles', 'City Hall'),
('meeting_01mazj9dpbfqztrmz4hnq1853j', 'City Council', 'held', '2025-06-13T01:00:00.000Z', 'America/Los_Angeles', 'Community Center');

INSERT OR IGNORE INTO meeting_body (meeting_id, body_id, position) VALUES
('meeting_01mazj9dpbfqztrmz4hnq1853g', 'body_01m9nvzyrnf25txmv53yycr8b6', 0),
('meeting_01mazj9dpbfqztrmz4hnq1853h', 'body_01m9nvzyrnf25txmv53yycr8b6', 0),
('meeting_01mazj9dpbfqztrmz4hnq1853j', 'body_01m9nvzyrnf25txmv53yycr8b6', 0);
