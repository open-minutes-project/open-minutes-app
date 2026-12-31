-- A meeting whose links a reader reports and whose speakers they name, for
-- e2e/reader-suggestions.spec.ts only. No body holds it, so no body's page or
-- coverage counts it.
INSERT
OR IGNORE INTO meeting (id, title, start_at, time_zone, status)
VALUES
  (
    'meeting_01m9nx1hnafqv8dves3cread00',
    'Reader Suggestions Meeting',
    '2018-05-03T18:00:00Z',
    'America/Los_Angeles',
    'held'
  );

INSERT
OR IGNORE INTO artifact (id, meeting_id, type, title, origin, extras)
VALUES
  (
    'artifact_01m9nx1hnvfzzzzzzzzzread01',
    'meeting_01m9nx1hnafqv8dves3cread00',
    'transcript',
    'Transcript',
    'machine',
    '{"youtubeId":"ReadersE2E1"}'
  ),
  (
    'artifact_01m9nx1hnvfzzzzzzzzzread02',
    'meeting_01m9nx1hnafqv8dves3cread00',
    'agenda',
    'Agenda',
    NULL,
    '{}'
  ),
  (
    'artifact_01m9nx1hnvfzzzzzzzzzread03',
    'meeting_01m9nx1hnafqv8dves3cread00',
    'minutes',
    'Minutes',
    NULL,
    '{}'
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
    'artifact_version_01m9nx1hnvfzzzzzzzzzread01',
    'artifact_01m9nx1hnvfzzzzzzzzzread01',
    'https://archive.org/download/example/readers.mp3',
    '2018-05-04T09:00:00Z',
    'text/vtt'
  ),
  (
    'artifact_version_01m9nx1hnvfzzzzzzzzzread02',
    'artifact_01m9nx1hnvfzzzzzzzzzread02',
    'https://example.org/e2e/readers-agenda.pdf',
    '2018-05-02T09:00:00Z',
    'application/pdf'
  ),
  (
    'artifact_version_01m9nx1hnvfzzzzzzzzzread03',
    'artifact_01m9nx1hnvfzzzzzzzzzread03',
    'https://example.org/e2e/readers-minutes.pdf',
    '2018-05-05T09:00:00Z',
    'application/pdf'
  );

INSERT
OR IGNORE INTO transcript (artifact_id, artifact_version_id, segments)
VALUES
  (
    'artifact_01m9nx1hnvfzzzzzzzzzread01',
    'artifact_version_01m9nx1hnvfzzzzzzzzzread01',
    '[[0,"Good evening and welcome to the culvert workshop.",1],[5000,"The culvert plan is in your packet.",2],[10000,"How wide is the culvert going to be?",3],[15000,"It will be twelve feet across.",4],[20000,"I would like it to be wider than that.",5],[25000,"We can bring back a wider culvert.",6]]'
  );

-- Names given in an earlier local run.
DELETE FROM transcript_speaker
WHERE
  artifact_version_id = 'artifact_version_01m9nx1hnvfzzzzzzzzzread01';
