-- Meetings a body has that were found on different days, for "What's new".
-- Applied to the local database before end-to-end tests only.
-- Seven found on one day, two more than are listed.
INSERT OR IGNORE INTO meeting (id, title, status, start_at, time_zone, created_at) VALUES
  ('meeting_01mb0n0000000000000000dx01', 'Dredging Hearing', 'scheduled', '2037-01-08T18:00:00Z', 'America/Los_Angeles', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  ('meeting_01mb0n0000000000000000dx02', 'Fee Workshop', 'cancelled', '2037-01-15T18:00:00Z', 'America/Los_Angeles', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  ('meeting_01mb0n0000000000000000dx03', 'Pier Tour', 'scheduled', '2037-01-22T18:00:00Z', 'America/Los_Angeles', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  ('meeting_01mb0n0000000000000000dx04', 'Budget Review', 'scheduled', '2037-01-29T18:00:00Z', 'America/Los_Angeles', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  ('meeting_01mb0n0000000000000000dx05', 'Lease Hearing', 'scheduled', '2037-02-05T18:00:00Z', 'America/Los_Angeles', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  ('meeting_01mb0n0000000000000000dx06', 'Safety Review', 'scheduled', '2037-02-12T18:00:00Z', 'America/Los_Angeles', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  ('meeting_01mb0n0000000000000000dx07', 'Moorage Hearing', 'scheduled', '2037-02-19T18:00:00Z', 'America/Los_Angeles', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  -- Found with older meetings, so it isn't news.
  ('meeting_01mb0n0000000000000000dx08', 'Founding Meeting', 'held', '2019-02-19T18:00:00Z', 'America/Los_Angeles', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days'));
INSERT OR IGNORE INTO meeting_body (meeting_id, body_id, position)
SELECT id, 'body_01kcfedjcqfnks02fx6bwnf6d2', 0 FROM meeting
WHERE id GLOB 'meeting_01mb0n0000000000000000dx0[1-8]';
