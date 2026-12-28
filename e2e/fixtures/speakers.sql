-- An older county business meeting whose transcript has numbered speakers the
-- roll call and the chair name, for naming them in end-to-end tests only.
INSERT
OR IGNORE INTO meeting (id, title, start_at, time_zone, status)
VALUES
  (
    'meeting_01m9nx1hnafqv8dves3cspeak0',
    'Speaker Names Meeting',
    '2019-03-07T18:00:00Z',
    'America/Los_Angeles',
    'held'
  );

INSERT
OR IGNORE INTO meeting_body (meeting_id, body_id)
VALUES
  (
    'meeting_01m9nx1hnafqv8dves3cspeak0',
    'body_01m9nvzyrnf25txmsjrdjbrec4'
  );

INSERT
OR IGNORE INTO artifact (id, meeting_id, type, title, origin, extras)
VALUES
  (
    'artifact_01m9nx1hnvfzzzzzzzzzzspeak',
    'meeting_01m9nx1hnafqv8dves3cspeak0',
    'transcript',
    'Transcript',
    'machine',
    '{"youtubeId":"SpeakerE2E1"}'
  );

-- Its agenda, since the board's coverage counts every meeting without one.
INSERT
OR IGNORE INTO artifact (id, meeting_id, type, title)
VALUES
  (
    'artifact_01m9nx1hnvfzzzzzzzzzagenda',
    'meeting_01m9nx1hnafqv8dves3cspeak0',
    'agenda',
    'Agenda'
  );

INSERT
OR IGNORE INTO artifact_version (
  id,
  artifact_id,
  source_url,
  retrieved_at,
  media_type
)
VALUES
  (
    'artifact_version_01m9nx1hnvfzzzzzzzzzzspeak',
    'artifact_01m9nx1hnvfzzzzzzzzzzspeak',
    'https://archive.org/download/example/speakers.mp3',
    '2019-03-08T09:00:00Z',
    'text/vtt'
  ),
  (
    'artifact_version_01m9nx1hnvfzzzzzzzzzagenda',
    'artifact_01m9nx1hnvfzzzzzzzzzagenda',
    'https://example.org/e2e/speakers-agenda.pdf',
    '2019-03-06T09:00:00Z',
    'application/pdf'
  );

INSERT
OR IGNORE INTO transcript (artifact_id, artifact_version_id, segments)
VALUES
  (
    'artifact_01m9nx1hnvfzzzzzzzzzzspeak',
    'artifact_version_01m9nx1hnvfzzzzzzzzzzspeak',
    '[[0,"I call this meeting to order. Any comments on the ferry? Commissioner Savas, go ahead.",1],[5000,"I have read the staff report twice and I still have a question about the cost of the ferry.",2],[15000,"Thank you, Commissioner Savas.",1],[18000,"My name is Alex and I live beside the ferry, so I hear it every night.",3],[26000,"Staff will bring a new estimate to the board next month.",4]]'
  );

-- Names given in an earlier local run.
DELETE FROM transcript_speaker
WHERE
  artifact_version_id = 'artifact_version_01m9nx1hnvfzzzzzzzzzzspeak';

-- Who the agenda names. It says who ran the meeting, so the voice that opens it
-- is certain; the other name rests on what was said.
INSERT
OR IGNORE INTO document_official (artifact_id, name, title, presided)
VALUES
  ('artifact_01m9nx1hnvfzzzzzzzzzagenda', 'Craig Roberts', 'Chair', 1),
  ('artifact_01m9nx1hnvfzzzzzzzzzagenda', 'Paul Savas', 'Commissioner', 0);
