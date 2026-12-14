-- An earlier version of the seeded agenda so the meeting page's version history
-- has a record with its own media metadata, applied after the fixtures.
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
    'artifact_version_01m9nx1hnvfzzzzzzzzzzzzzzy',
    'artifact_01m9nx1hnvejab2d87z7h9tr6r',
    'https://www.clackamas.us/meetings/bcc/business/2026-12-03-agenda.pdf',
    '2026-12-01T19:50:00Z',
    'application/pdf'
  );
