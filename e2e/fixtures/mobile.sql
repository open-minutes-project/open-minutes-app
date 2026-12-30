-- Long names and addresses, which are what breaks a phone's layout. Applied
-- to the local database before end-to-end tests only.
INSERT OR IGNORE INTO body (id, jurisdiction_id, name, classification) VALUES
  ('body_01mbph0ne0ehsatgeevxc31dt0', 'jurisdiction_01ma6t1z2hfcas36bvp1et23kb', 'Joint Advisory Committee on Regional Transportation (JPACT)', 'committee');
INSERT OR IGNORE INTO meeting (id, title, status, start_at, time_zone, url) VALUES
  ('meeting_01mbph0ne0ehsatgeevxc31dt1', 'Public Hearing', 'scheduled', '2036-01-05T18:00:00Z', 'America/Los_Angeles', 'https://examplepublicschoolsdistrict.community.meetingsplatform.example.com/one'),
  ('meeting_01mbph0ne0ehsatgeevxc31dt2', 'Public Hearing on Boundaries', 'scheduled', '2036-01-09T18:00:00Z', 'America/Los_Angeles', NULL),
  ('meeting_01mbph0ne0ehsatgeevxc31dt3', 'Public Hearing on Closures', 'scheduled', '2036-01-09T23:00:00Z', 'America/Los_Angeles', NULL),
  ('meeting_01mbph0ne0ehsatgeevxc31dt4', 'Public Hearing on Budgets', 'scheduled', '2036-11-25T18:00:00Z', 'America/Los_Angeles', NULL);
INSERT OR IGNORE INTO meeting_body (meeting_id, body_id, position) VALUES
  ('meeting_01mbph0ne0ehsatgeevxc31dt1', 'body_01mbph0ne0ehsatgeevxc31dt0', 0),
  ('meeting_01mbph0ne0ehsatgeevxc31dt2', 'body_01mbph0ne0ehsatgeevxc31dt0', 0),
  ('meeting_01mbph0ne0ehsatgeevxc31dt3', 'body_01mbph0ne0ehsatgeevxc31dt0', 0),
  ('meeting_01mbph0ne0ehsatgeevxc31dt4', 'body_01mbph0ne0ehsatgeevxc31dt0', 0);
INSERT OR IGNORE INTO agenda_item (id, meeting_id, position, number, title) VALUES
  ('agenda_item_01mbph0ne0ehsatgeevxc31dt5', 'meeting_01mbph0ne0ehsatgeevxc31dt1', 1, '1', 'Send written comments to communications@exampledistrict.example.gov');
