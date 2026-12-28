-- A machine transcript of the seeded Clackamas County business meeting's
-- recording, with speaker labels as a transcription worker sends them,
-- applied to the local database before end-to-end tests only.
-- Production gets transcripts from imports, never from this file.
INSERT
OR IGNORE INTO artifact (id, meeting_id, type, title, origin, extras)
VALUES
  (
    'artifact_01m9nx1hnvfzzzzzzzzzzzzzzz',
    'meeting_01m9nx1hnafqv8dves3c34zq0m',
    'transcript',
    'Transcript',
    'machine',
    '{"youtubeId":"WihTFpJ9XLA"}'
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
    'artifact_version_01m9nx1hnvfzzzzzzzzzzzzzzz',
    'artifact_01m9nx1hnvfzzzzzzzzzzzzzzz',
    'https://archive.org/download/example/example.mp3',
    '2026-12-04T09:00:00Z',
    'text/vtt'
  );

INSERT
OR IGNORE INTO transcript (artifact_id, artifact_version_id, segments)
VALUES
  (
    'artifact_01m9nx1hnvfzzzzzzzzzzzzzzz',
    'artifact_version_01m9nx1hnvfzzzzzzzzzzzzzzz',
    '[[0,"Good morning. This business meeting of the Board of County Commissioners will come to order.",1],[4000,"Would the clerk please call the roll?",1],[8000,"All five commissioners are present.",2],[65000,"We will now take up the intergovernmental agreement amendment with the housing authority.",1],[130000,"Is there a motion?",1],[132000,"I move to approve the amendment.",3],[135000,"Second.",1],[137000,"It is moved and seconded. Clerk, please call the poll. Commissioner Savas?",1],[140000,"Aye.",2],[142000,"Commissioner Helm?",2],[143000,"Aye.",1],[145000,"The motion carries.",2],[147000,"Thank you. That concludes our business.",1]]'
  );
