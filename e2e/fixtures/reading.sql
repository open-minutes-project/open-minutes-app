-- Meetings for the meeting page's overview, agenda states, transcript
-- versions and agenda timestamps (#133-#135). Applied to the local database
-- before end-to-end tests only. All three belong to a test-only body and are
-- invented, not public records.
--
-- 1. A packet but no extracted agenda items, with captions and a computer
--    transcript. Its recording plays as a file, from a Swagit-style page.
-- 2. An agenda document with items, two transcripts, and verified starts:
--    one inside the computer transcript, one past the end of the captions.
--    Each transcript is of its own YouTube recording.
-- 3. A held meeting with no records found.
INSERT OR IGNORE INTO meeting (id, title, status, start_at, time_zone, location, url) VALUES
  ('meeting_01ma30ev2vft7tde4b9kb6kaac', 'Policy Session', 'held', '2026-11-10T17:00:00Z', 'America/Los_Angeles', NULL, NULL),
  ('meeting_01ma30ev32f53sa6pvbbhawn7c', 'Work Session', 'held', '2026-11-12T17:00:00Z', 'America/Los_Angeles', NULL, NULL),
  ('meeting_01ma30ev33frk9r6w9wfcxqn4x', 'Special Meeting', 'held', '2026-11-14T17:00:00Z', 'America/Los_Angeles', NULL, NULL);

INSERT OR IGNORE INTO meeting_body (meeting_id, body_id, position) VALUES
  ('meeting_01ma30ev2vft7tde4b9kb6kaac', 'body_01kcfedjc0ehsatgeevxc31dth', 0),
  ('meeting_01ma30ev32f53sa6pvbbhawn7c', 'body_01kcfedjc0ehsatgeevxc31dth', 0),
  ('meeting_01ma30ev33frk9r6w9wfcxqn4x', 'body_01kcfedjc0ehsatgeevxc31dth', 0);

INSERT OR IGNORE INTO artifact (id, meeting_id, type, title, sequence, origin, extras) VALUES
  ('artifact_01ma30ev33fvs8je1br23tmqvd', 'meeting_01ma30ev2vft7tde4b9kb6kaac', 'packet', 'Meeting worksheet', 0, NULL, '{}'),
  ('artifact_01ma30ev37eh0tktdtpq7e79wr', 'meeting_01ma30ev2vft7tde4b9kb6kaac', 'transcript', 'Captions', 0, 'platform_captions', '{}'),
  ('artifact_01ma30ev37fyf8kr8w9gxwwyys', 'meeting_01ma30ev2vft7tde4b9kb6kaac', 'transcript', 'Speech recognition', 1, 'machine', '{}'),
  ('artifact_01ma30ev37f6ea5kvhvkrqefpa', 'meeting_01ma30ev32f53sa6pvbbhawn7c', 'agenda', 'Agenda', 0, NULL, '{}'),
  ('artifact_01ma30ev37fjqbpy4q7jv3cxct', 'meeting_01ma30ev32f53sa6pvbbhawn7c', 'transcript', 'Captions', 0, 'platform_captions', '{"youtubeId":"e2eVideoOne"}'),
  ('artifact_01ma30ev37eqba81wqvevbavwv', 'meeting_01ma30ev32f53sa6pvbbhawn7c', 'transcript', 'Speech recognition', 1, 'machine', '{"youtubeId":"e2eVideoTwo"}'),
  ('artifact_01ma30ev38e5x8t4c1q9w2r7k3', 'meeting_01ma30ev2vft7tde4b9kb6kaac', 'video', 'Video', 0, NULL, '{}'),
  ('artifact_01ma30ev38e5x8t4c1q9w2r7k4', 'meeting_01ma30ev32f53sa6pvbbhawn7c', 'video', 'Part one', 0, NULL, '{"youtubeId":"e2eVideoOne"}'),
  ('artifact_01ma30ev38e5x8t4c1q9w2r7k5', 'meeting_01ma30ev32f53sa6pvbbhawn7c', 'video', 'Part two', 1, NULL, '{"youtubeId":"e2eVideoTwo"}');

INSERT OR IGNORE INTO artifact_version (id, artifact_id, source_url, retrieved_at, media_type) VALUES
  ('artifact_version_01ma30ev37e1jsp2rv111n1y91', 'artifact_01ma30ev33fvs8je1br23tmqvd', 'https://example.org/e2e/worksheet.txt', '2026-11-09T09:00:00Z', 'text/plain'),
  ('artifact_version_01ma30ev37e1jsp2rv111n1y92', 'artifact_01ma30ev33fvs8je1br23tmqvd', 'https://example.org/e2e/worksheet.pdf', '2026-11-11T09:00:00Z', 'application/pdf'),
  ('artifact_version_01ma30ev37em98jerxgbjdc60y', 'artifact_01ma30ev37eh0tktdtpq7e79wr', 'https://example.org/e2e/policy.vtt', '2026-11-11T09:00:00Z', 'text/vtt'),
  ('artifact_version_01ma30ev37ex182rvap6k54c8w', 'artifact_01ma30ev37fyf8kr8w9gxwwyys', 'https://example.org/e2e/policy.mp3', '2026-11-12T09:00:00Z', 'text/vtt'),
  ('artifact_version_01ma30ev37fb8bj9639ybvh428', 'artifact_01ma30ev37f6ea5kvhvkrqefpa', 'https://example.org/e2e/work-agenda.pdf', '2026-11-11T09:00:00Z', 'application/pdf'),
  ('artifact_version_01ma30ev37eb7bn33as1bcvpgd', 'artifact_01ma30ev37fjqbpy4q7jv3cxct', 'https://example.org/e2e/work.vtt', '2026-11-13T09:00:00Z', 'text/vtt'),
  ('artifact_version_01ma30ev37ewvtbqr5m8pchsed', 'artifact_01ma30ev37eqba81wqvevbavwv', 'https://example.org/e2e/work.mp3', '2026-11-14T09:00:00Z', 'text/vtt'),
  ('artifact_version_01ma30ev38e5x8t4c1q9w2r7k3', 'artifact_01ma30ev38e5x8t4c1q9w2r7k3', 'https://e2e.new.swagit.com/videos/1', '2026-11-11T09:00:00Z', NULL),
  ('artifact_version_01ma30ev38e5x8t4c1q9w2r7k4', 'artifact_01ma30ev38e5x8t4c1q9w2r7k4', 'https://www.youtube.com/watch?v=e2eVideoOne&t=30s', '2026-11-13T09:00:00Z', NULL),
  ('artifact_version_01ma30ev38e5x8t4c1q9w2r7k5', 'artifact_01ma30ev38e5x8t4c1q9w2r7k5', 'https://youtu.be/e2eVideoTwo', '2026-11-13T09:00:00Z', NULL);

INSERT OR IGNORE INTO transcript (artifact_id, artifact_version_id, segments) VALUES
  ('artifact_01ma30ev37eh0tktdtpq7e79wr', 'artifact_version_01ma30ev37em98jerxgbjdc60y', '[[0,"welcome to the policy session about zebra crossings"],[70000,"captions say the bridge study is next"]]'),
  ('artifact_01ma30ev37fyf8kr8w9gxwwyys', 'artifact_version_01ma30ev37ex182rvap6k54c8w', '[[0,"Welcome to the policy session about zebra crossings."],[70000,"The bridge study is next, and the zebra crossings come after."],[140000,"That ends the policy session."]]'),
  ('artifact_01ma30ev37fjqbpy4q7jv3cxct', 'artifact_version_01ma30ev37eb7bn33as1bcvpgd', '[[0,"captions of the work session"],[60000,"captions of the plan update"]]'),
  ('artifact_01ma30ev37eqba81wqvevbavwv', 'artifact_version_01ma30ev37ewvtbqr5m8pchsed', '[[0,"The work session will come to order."],[120000,"Staff will present the plan update."],[180000,"Here is the transportation plan update from staff."]]');

INSERT OR IGNORE INTO agenda_item (id, meeting_id, position, number, title, transcript_artifact_id, transcript_start_ms) VALUES
  ('agenda_item_01ma30ev37evyb3sf1d7hdaj8w', 'meeting_01ma30ev32f53sa6pvbbhawn7c', 1, '1', 'Transportation plan update', 'artifact_01ma30ev37eqba81wqvevbavwv', 130000),
  ('agenda_item_01ma30ev37ew4sm7gt04fx89jr', 'meeting_01ma30ev32f53sa6pvbbhawn7c', 2, '2', 'Budget hearing', 'artifact_01ma30ev37fjqbpy4q7jv3cxct', 99000000),
  ('agenda_item_01ma30ev37ezkrdsf4krsz3684', 'meeting_01ma30ev32f53sa6pvbbhawn7c', 3, '3', 'Public comment', NULL, NULL);
