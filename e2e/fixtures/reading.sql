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
-- 4. An agenda with sections, whose documents and topics repeat its titles,
--    and a computer transcript with a roll call and short replies. One item's
--    start is known.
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

INSERT OR IGNORE INTO meeting (id, title, status, start_at, time_zone, location, url) VALUES
  ('meeting_01ma30ev39q5v459a725akjt1t', 'Budget Hearing', 'held', '2026-11-08T17:00:00Z', 'America/Los_Angeles', NULL, NULL);

INSERT OR IGNORE INTO meeting_body (meeting_id, body_id, position) VALUES
  ('meeting_01ma30ev39q5v459a725akjt1t', 'body_01kcfedjc0ehsatgeevxc31dth', 0);

INSERT OR IGNORE INTO matter (id, title) VALUES
  ('matter_01ma30ev39jg9ft6ft0a5cp77q', 'Approval of a resolution adopting the budget'),
  ('matter_01ma30ev39zgrnxhhas88y3vjg', 'Social games license, File No. 12');

INSERT OR IGNORE INTO agenda_item (id, meeting_id, parent_id, matter_id, position, number, title, description) VALUES
  ('agenda_item_01ma30ev394jjfsz2zgqp07ywh', 'meeting_01ma30ev39q5v459a725akjt1t', NULL, NULL, 1, NULL, 'Call to order', NULL),
  ('agenda_item_01ma30ev3970anasgnsk1kesmv', 'meeting_01ma30ev39q5v459a725akjt1t', NULL, NULL, 2, 'II', 'Consent agenda', '(These items are routine and will not be discussed one by one. The board approves them in one motion unless a member asks, before the vote, to discuss an item in its regular order. Staff can answer questions about any of them. A person who wants to speak about an item can do so when the chair calls for public comment, before the vote.)'),
  ('agenda_item_01ma30ev392szb2zz3tdrevsfk', 'meeting_01ma30ev39q5v459a725akjt1t', 'agenda_item_01ma30ev3970anasgnsk1kesmv', NULL, 3, 'II.A.1', 'Approval of a contract with Example Facilities for janitorial services at the clinic', 'Total value is $278,046 for 5 years.'),
  ('agenda_item_01ma30ev398mafsn6en4z563x4', 'meeting_01ma30ev39q5v459a725akjt1t', 'agenda_item_01ma30ev3970anasgnsk1kesmv', 'matter_01ma30ev39jg9ft6ft0a5cp77q', 4, 'II.A.10', 'Approval of a resolution adopting the budget', 'Approval of a resolution adopting the budget.'),
  ('agenda_item_01ma30ev392t05q3v0rqt24bcm', 'meeting_01ma30ev39q5v459a725akjt1t', 'agenda_item_01ma30ev3970anasgnsk1kesmv', 'matter_01ma30ev39zgrnxhhas88y3vjg', 5, 'II.B', 'Renewal of a license', NULL),
  ('agenda_item_01ma30ev39cagct38hq3e86q9h', 'meeting_01ma30ev39q5v459a725akjt1t', NULL, NULL, 6, 'III', 'Adjourn', NULL);

INSERT OR IGNORE INTO artifact (id, meeting_id, agenda_item_id, type, title, sequence, origin, extras) VALUES
  ('artifact_01ma30ev393hg5r0gwjyqr39ds', 'meeting_01ma30ev39q5v459a725akjt1t', 'agenda_item_01ma30ev392szb2zz3tdrevsfk', 'attachment', 'Approval of a contract with Example Facilities for janitorial services at the clinic', 0, NULL, '{}'),
  ('artifact_01ma30ev39jz3w01g4k1ds9kb2', 'meeting_01ma30ev39q5v459a725akjt1t', 'agenda_item_01ma30ev392szb2zz3tdrevsfk', 'attachment', 'Exhibit A', 1, NULL, '{}'),
  ('artifact_01ma30ev3991d1j39r56mwhje6', 'meeting_01ma30ev39q5v459a725akjt1t', 'agenda_item_01ma30ev398mafsn6en4z563x4', 'attachment', 'II.A.10. Approval of a Resolution Adopting the Budget', 2, NULL, '{}');

INSERT OR IGNORE INTO artifact_version (id, artifact_id, source_url, retrieved_at, media_type) VALUES
  ('artifact_version_01ma30ev39bev8nk8qrexj1hts', 'artifact_01ma30ev393hg5r0gwjyqr39ds', 'https://docs.example.org/e2e/contract.pdf', '2026-11-08T09:00:00Z', 'application/pdf'),
  ('artifact_version_01ma30ev39wypybdm0ebq7yj3v', 'artifact_01ma30ev39jz3w01g4k1ds9kb2', 'https://docs.example.org/e2e/exhibit.pdf', '2026-11-08T09:00:00Z', 'application/pdf'),
  ('artifact_version_01ma30ev39h39mnjs2p1w3zbb3', 'artifact_01ma30ev3991d1j39r56mwhje6', 'https://docs.example.org/e2e/resolution.doc', '2026-11-08T09:00:00Z', 'application/msword');

INSERT OR IGNORE INTO artifact (id, meeting_id, type, title, sequence, origin, extras) VALUES
  ('artifact_01ma30ev3a7d2kq9w4x8tnbe5r', 'meeting_01ma30ev39q5v459a725akjt1t', 'transcript', 'Speech recognition', 0, 'machine', '{}');

INSERT OR IGNORE INTO artifact_version (id, artifact_id, source_url, retrieved_at, media_type) VALUES
  ('artifact_version_01ma30ev3a1mvz6h0y3cgpjsf2', 'artifact_01ma30ev3a7d2kq9w4x8tnbe5r', 'https://example.org/e2e/budget.mp3', '2026-11-09T09:00:00Z', 'text/vtt');

INSERT OR IGNORE INTO transcript (artifact_id, artifact_version_id, segments) VALUES
  ('artifact_01ma30ev3a7d2kq9w4x8tnbe5r', 'artifact_version_01ma30ev3a1mvz6h0y3cgpjsf2', '[[0,"Welcome to the budget hearing. Would the clerk please call the roll?",1],[6000,"Rivera?",2],[8000,"Here.",3],[9000,"Zimmerman? Absent. Is Baker here?",2],[13000,"Here.",4],[14000,"Clark?",2],[16000,"Here, good morning.",5],[18000,"Thank you. We have five members and a quorum, so we will start.",1],[1000000,"The first contract is for janitorial services at the clinic, and staff recommend it.",6],[1010000,"Any questions?",1],[1012000,"No.",3],[1013000,"None from me.",4],[2000000,"Next is the consent agenda, which the board takes in one motion.",1],[2800000,"That was the last item, so this hearing is closed. Thank you all for coming.",1]]');

UPDATE agenda_item SET transcript_artifact_id = 'artifact_01ma30ev3a7d2kq9w4x8tnbe5r', transcript_start_ms = 1990000
WHERE meeting_id = 'meeting_01ma30ev39q5v459a725akjt1t' AND number = 'II';

INSERT OR IGNORE INTO transcript_speaker (artifact_version_id, speaker, kind, name, role, confirmed_at) VALUES
  ('artifact_version_01ma30ev3a1mvz6h0y3cgpjsf2', 2, 'named', 'Jordan Example', 'Clerk', '2026-11-10T09:00:00Z');

-- 5. A city council's meeting with everything: a place, a recording, an agenda
--    and an official page, but no minutes. Measures a phone's first screen.
INSERT OR IGNORE INTO meeting (id, title, status, start_at, time_zone, location, url) VALUES
  ('meeting_01ma30ev3bkq7d2xw9s4tnc6hz', 'City Council', 'held', '2026-11-06T22:00:00Z', 'America/Los_Angeles', 'City Hall, Council Chambers, 2nd Floor – 1221 SW Example Avenue, Example, OR 97204', 'https://www.example.org/council/2026-11-06');
INSERT OR IGNORE INTO meeting_body (meeting_id, body_id, position) VALUES
  ('meeting_01ma30ev3bkq7d2xw9s4tnc6hz', 'body_01kcfedjc0ehsatgeevxc31dth', 0);
INSERT OR IGNORE INTO agenda_item (id, meeting_id, position, number, title) VALUES
  ('agenda_item_01ma30ev3b5w8r1yq6gkmzv0dt', 'meeting_01ma30ev3bkq7d2xw9s4tnc6hz', 1, '1', 'Agenda approval');
INSERT OR IGNORE INTO artifact (id, meeting_id, type, title, sequence, origin, extras) VALUES
  ('artifact_01ma30ev3b0a1gd2he3jk4mn5p', 'meeting_01ma30ev3bkq7d2xw9s4tnc6hz', 'agenda', 'Agenda', 0, NULL, '{}'),
  ('artifact_01ma30ev3b1b2hd3je4km5np6q', 'meeting_01ma30ev3bkq7d2xw9s4tnc6hz', 'video', 'Video', 0, NULL, '{"youtubeId":"e2eCouncil1"}'),
  ('artifact_01ma30ev3b2c3jd4ke5mn6pq7r', 'meeting_01ma30ev3bkq7d2xw9s4tnc6hz', 'transcript', 'Speech recognition', 0, 'machine', '{"youtubeId":"e2eCouncil1"}');
INSERT OR IGNORE INTO artifact_version (id, artifact_id, source_url, retrieved_at, media_type) VALUES
  ('artifact_version_01ma30ev3b3d4ke5mf6np7qr8s', 'artifact_01ma30ev3b0a1gd2he3jk4mn5p', 'https://www.example.org/council/agenda', '2026-11-06T09:00:00Z', 'text/html'),
  ('artifact_version_01ma30ev3b4e5mf6ng7pq8rs9t', 'artifact_01ma30ev3b1b2hd3je4km5np6q', 'https://www.youtube.com/watch?v=e2eCouncil1', '2026-11-07T09:00:00Z', NULL),
  ('artifact_version_01ma30ev3b5f6ng7ph8qr9stav', 'artifact_01ma30ev3b2c3jd4ke5mn6pq7r', 'https://archive.org/download/e2e/council.mp3', '2026-11-07T09:00:00Z', 'text/vtt');
INSERT OR IGNORE INTO transcript (artifact_id, artifact_version_id, segments, model) VALUES
  ('artifact_01ma30ev3b2c3jd4ke5mn6pq7r', 'artifact_version_01ma30ev3b5f6ng7ph8qr9stav', '[[574000,"Good afternoon. I am calling to order this meeting of the City Council.",1],[1900000,"The next item is a hearing.",1],[3700000,"We are adjourned.",1]]', 'mlx-community/cohere-transcribe-2.0-8bit');

-- 6. A meeting with an agenda, minutes and a recording, not transcribed yet.
INSERT OR IGNORE INTO meeting (id, title, status, start_at, time_zone, url) VALUES
  ('meeting_01ma30ev4c5t9x2wq7m8zkd3ha', 'Planning Session', 'held', '2026-11-04T22:00:00Z', 'America/Los_Angeles', 'https://www.example.org/council/2026-11-04');
INSERT OR IGNORE INTO meeting_body (meeting_id, body_id, position) VALUES
  ('meeting_01ma30ev4c5t9x2wq7m8zkd3ha', 'body_01kcfedjc0ehsatgeevxc31dth', 0);
INSERT OR IGNORE INTO agenda_item (id, meeting_id, position, number, title) VALUES
  ('agenda_item_01ma30ev4c6v0y3xr8n9amd4jb', 'meeting_01ma30ev4c5t9x2wq7m8zkd3ha', 1, '1', 'Sidewalk plan');
INSERT OR IGNORE INTO artifact (id, meeting_id, type, title, sequence, origin, extras) VALUES
  ('artifact_01ma30ev4c7w1z4ys9p0bne5kc', 'meeting_01ma30ev4c5t9x2wq7m8zkd3ha', 'minutes', 'Minutes', 0, NULL, '{}'),
  ('artifact_01ma30ev4c8x2a5zt0q1cpf6md', 'meeting_01ma30ev4c5t9x2wq7m8zkd3ha', 'video', 'Video', 0, NULL, '{"youtubeId":"e2ePlan0001"}');
INSERT OR IGNORE INTO artifact_version (id, artifact_id, source_url, retrieved_at, media_type) VALUES
  ('artifact_version_01ma30ev4c9y3b60v1r2dqg7ne', 'artifact_01ma30ev4c7w1z4ys9p0bne5kc', 'https://www.example.org/council/minutes', '2026-11-05T09:00:00Z', 'text/html'),
  ('artifact_version_01ma30ev4caz4c71w2s3erh8pf', 'artifact_01ma30ev4c8x2a5zt0q1cpf6md', 'https://www.youtube.com/watch?v=e2ePlan0001', '2026-11-05T09:00:00Z', NULL);
