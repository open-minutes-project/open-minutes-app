-- Recording backfills (issue #55). One row per video in a dataset such as
-- DistrictView, with the meeting it was matched to. Unmatched videos stay
-- here, listed on the admin backfill page, and are matched again as older
-- meetings are imported.
CREATE TABLE video_backfill (
  youtube_id TEXT PRIMARY KEY NOT NULL,
  -- Such as 'districtview-v16'.
  dataset TEXT NOT NULL,
  jurisdiction_id TEXT NOT NULL REFERENCES jurisdiction (id),
  title TEXT NOT NULL,
  published_at TEXT NOT NULL,
  -- The meeting date the dataset gives, if any.
  meeting_date TEXT CHECK (meeting_date IS NULL OR date(meeting_date) = meeting_date),
  meeting_id TEXT REFERENCES meeting (id) ON DELETE SET NULL,
  -- Why it isn't matched yet, for the review list.
  unmatched_reason TEXT,
  transcript TEXT NOT NULL DEFAULT 'pending' CHECK (
    transcript IN ('pending', 'imported', 'none')
  ),
  checked_at TEXT NOT NULL
) STRICT;

CREATE INDEX video_backfill_meeting ON video_backfill (meeting_id);
