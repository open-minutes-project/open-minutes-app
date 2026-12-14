-- The caption lookup and Whisper find recordings by the host's top-level
-- `extras.youtubeId`, which only the recording channels set. Plugins keep
-- their own copy under their namespace (ADR 0006), so most Clackamas County
-- recordings were never looked up or transcribed. Imports now set it from the
-- URL of any YouTube recording (workers/ingest/src/youtube.ts); this fills it
-- in for recordings already stored, from their latest version's URL.
WITH
  latest AS (
    SELECT
      a.id,
      (
        SELECT
          v.source_url
        FROM
          artifact_version AS v
        WHERE
          v.artifact_id = a.id
        ORDER BY
          v.retrieved_at DESC,
          v.created_at DESC
        LIMIT
          1
      ) AS url
    FROM
      artifact AS a
    WHERE
      a.type IN ('video', 'audio')
      AND json_extract(a.extras, '$.youtubeId') IS NULL
  ),
  ids AS (
    SELECT
      id,
      CASE
        WHEN instr(url, 'youtube.com/watch?v=') > 0 THEN substr(url, instr(url, 'watch?v=') + 8, 11)
        WHEN instr(url, 'youtube.com/live/') > 0 THEN substr(url, instr(url, '/live/') + 6, 11)
        WHEN instr(url, '://youtu.be/') > 0 THEN substr(url, instr(url, 'youtu.be/') + 9, 11)
      END AS youtube_id
    FROM
      latest
  )
UPDATE artifact
SET
  extras = json_set(
    extras,
    '$.youtubeId',
    (
      SELECT
        youtube_id
      FROM
        ids
      WHERE
        ids.id = artifact.id
    )
  )
WHERE
  id IN (
    SELECT
      id
    FROM
      ids
    WHERE
      length(youtube_id) = 11
      AND youtube_id NOT GLOB '*[^A-Za-z0-9_-]*'
  );
