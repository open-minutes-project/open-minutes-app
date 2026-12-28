-- Seed end-to-end states for the Background work console and targeted
-- transcription controls. Applied to the local database only.

-- Clear manual work from earlier test runs without touching unrelated local
-- jobs. The e2e admin owns every run created by these tests.
DELETE FROM transcription_job WHERE youtube_id LIKE 'e2e%';
DELETE FROM caption_check WHERE youtube_id LIKE 'e2e%';
DELETE FROM transcription_worker
WHERE name = 'Test Mac' OR name LIKE 'E2E Test Mac%';
DELETE FROM auth_device_code;
DELETE FROM auth_rate_limit;
DELETE FROM rate_counter;
DELETE FROM app_meta WHERE key LIKE 'schedule_pause:%';
DELETE FROM job_run
WHERE requested_by = (
    SELECT id FROM auth_user WHERE email = 'e2e-admin@example.org'
  )
  OR dedup_key LIKE 'e2e:%'
  OR target_id IN (
    'meeting_01m9v650qyets935qkefhdyvdf',
    'meeting_01m9v650r0fjrvprh1e5hf515k',
    'meeting_01m9v650r0fwr88dhb0fvs70rg',
    'meeting_01m9v650r0fhk8k8pdtpw9xzmw',
    'meeting_01m9v650r0fhq8k8pdtpw9xzmw',
    'meeting_01m9v650r0fhr8k8pdtpw9xzmw',
    'meeting_01m9v650r0fhs8k8pdtpw9xzmw'
  );
DELETE FROM meeting_body
WHERE meeting_id IN (
  'meeting_01m9v650qyets935qkefhdyvdf',
  'meeting_01m9v650r0fjrvprh1e5hf515k',
  'meeting_01m9v650r0fwr88dhb0fvs70rg',
  'meeting_01m9v650r0fhk8k8pdtpw9xzmw',
  'meeting_01m9v650r0fhq8k8pdtpw9xzmw'
);
-- Review-queue specs assert on the reports and suggestions they just made, so
-- drop unfinished work left by an earlier local e2e run. Audit rows are
-- append-only, so only proposals without a decision are removed.
DELETE FROM proposal
WHERE status IN ('pending', 'stale')
  AND proposed_by IN (
    SELECT id FROM auth_user WHERE email LIKE 'e2e-reader-%'
  )
  AND NOT EXISTS (
    SELECT 1 FROM audit_event WHERE proposal_id = proposal.id
  );

INSERT OR IGNORE INTO meeting (
  id, title, status, start_at, time_zone, location
) VALUES
  ('meeting_01m9v650qyets935qkefhdyvdf', 'E2E Transcription Available', 'held', '2026-12-09T18:00:00Z', 'America/Los_Angeles', 'City Hall'),
  ('meeting_01m9v650r0fjrvprh1e5hf515k', 'E2E Transcription Retry', 'held', '2026-12-08T18:00:00Z', 'America/Los_Angeles', 'City Hall'),
  ('meeting_01m9v650r0fwr88dhb0fvs70rg', 'E2E Transcription Active', 'held', '2026-12-07T18:00:00Z', 'America/Los_Angeles', 'City Hall'),
  ('meeting_01m9v650r0fhk8k8pdtpw9xzmw', 'E2E No Recording', 'held', '2026-12-06T18:00:00Z', 'America/Los_Angeles', 'City Hall'),
  ('meeting_01m9v650r0fhq8k8pdtpw9xzmw', 'E2E Transcription YouTube', 'held', '2026-12-05T18:00:00Z', 'America/Los_Angeles', 'City Hall'),
  ('meeting_01m9v650r0fhr8k8pdtpw9xzmw', 'E2E Transcript Without Labels', 'held', '2026-12-04T18:00:00Z', 'America/Los_Angeles', 'City Hall'),
  ('meeting_01m9v650r0fhs8k8pdtpw9xzmw', 'E2E Transcript With Labels', 'held', '2026-12-04T19:00:00Z', 'America/Los_Angeles', 'City Hall');

INSERT OR IGNORE INTO artifact (id, meeting_id, type, title, extras) VALUES
  ('artifact_01m9v650r0fjyad1wtefavdx7y', 'meeting_01m9v650qyets935qkefhdyvdf', 'video', 'Video', '{"youtubeId":"e2eAvailable"}'),
  ('artifact_01m9v650r0ekbr3995675swegh', 'meeting_01m9v650r0fjrvprh1e5hf515k', 'video', 'Video', '{"youtubeId":"e2eRetry"}'),
  ('artifact_01m9v650r0f34rwj3vy54gh3mr', 'meeting_01m9v650r0fwr88dhb0fvs70rg', 'video', 'Video', '{"youtubeId":"e2eActive"}'),
  ('artifact_01m9v650r0f85k8pdtpw9xzmqa', 'meeting_01m9v650r0fhq8k8pdtpw9xzmw', 'video', 'Video', '{"youtubeId":"e2eFallback"}');

INSERT OR IGNORE INTO artifact_version (
  id, artifact_id, source_url, retrieved_at, media_type
) VALUES
  ('artifact_version_01m9v65kaje2qa2df9msrjha9g', 'artifact_01m9v650r0fjyad1wtefavdx7y', 'https://youtu.be/e2eAvailable', '2026-12-09T20:00:00Z', 'video/youtube'),
  ('artifact_version_01m9v65kamfb7b700q4mtp1ywr', 'artifact_01m9v650r0ekbr3995675swegh', 'https://youtu.be/e2eRetry', '2026-12-08T20:00:00Z', 'video/youtube'),
  ('artifact_version_01m9v65kamex1t211qe93978ta', 'artifact_01m9v650r0f34rwj3vy54gh3mr', 'https://youtu.be/e2eActive', '2026-12-07T20:00:00Z', 'video/youtube'),
  ('artifact_version_01m9v65kanbq8k8pdtpw9xzmqa', 'artifact_01m9v650r0f85k8pdtpw9xzmqa', 'https://youtu.be/e2eFallback', '2026-12-05T20:00:00Z', 'video/youtube');

INSERT OR IGNORE INTO caption_check (
  youtube_id, checked_at, outcome, archive_item, audio_file
) VALUES
  ('e2eRetry', '2026-12-13T12:00:00Z', 'not_archived', NULL, NULL),
  ('e2eActive', '2026-12-13T12:00:00Z', 'no_captions', 'e2e-item', 'e2e.mp3'),
  ('e2eFallback', '2026-12-13T12:00:00Z', 'not_archived', NULL, NULL);

-- A real queued job for an enrolled worker to claim, and device codes for
-- error states the browser cannot otherwise create quickly.
INSERT OR IGNORE INTO transcription_job (
  youtube_id, workflow_id, status, engine, model, archive_item, audio_file,
  audio_seconds, started_at, finished_at, error, worker_id, lease_until,
  attempts, job_run_id
) VALUES
  (
    'e2eWorker', '', 'queued', 'worker', NULL, 'e2e-worker-item',
    'e2e-worker.mp3', 120, '2000-01-01T00:00:00.000Z', NULL, NULL, NULL, NULL,
    0, NULL
  );

-- A machine transcript without speaker labels, made by an earlier job, and a
-- connected worker, so an admin can ask for it to be redone.
INSERT OR IGNORE INTO artifact (
  id, meeting_id, type, title, origin, extras
) VALUES
  ('artifact_01m9v650r0f95k8pdtpw9xzmqa', 'meeting_01m9v650r0fhr8k8pdtpw9xzmw', 'video', 'Video', NULL, '{"youtubeId":"e2eUnlabeled"}'),
  ('artifact_01m9v650r0f96k8pdtpw9xzmqa', 'meeting_01m9v650r0fhr8k8pdtpw9xzmw', 'transcript', 'Speech recognition', 'machine', '{"youtubeId":"e2eUnlabeled"}'),
  ('artifact_01m9v650r0f97k8pdtpw9xzmqa', 'meeting_01m9v650r0fhs8k8pdtpw9xzmw', 'video', 'Video', NULL, '{"youtubeId":"e2eLabeled"}'),
  ('artifact_01m9v650r0f98k8pdtpw9xzmqa', 'meeting_01m9v650r0fhs8k8pdtpw9xzmw', 'transcript', 'Speech recognition', 'machine', '{"youtubeId":"e2eLabeled","diarizer":"e2e-diarizer"}');
INSERT OR IGNORE INTO artifact_version (
  id, artifact_id, source_url, retrieved_at, media_type
) VALUES
  ('artifact_version_01m9v65kanbr8k8pdtpw9xzmqa', 'artifact_01m9v650r0f96k8pdtpw9xzmqa', 'https://archive.org/download/e2e-unlabeled/e2e.mp3', '2026-12-04T20:00:00Z', 'text/vtt'),
  ('artifact_version_01m9v65kanbt8k8pdtpw9xzmqa', 'artifact_01m9v650r0f98k8pdtpw9xzmqa', 'https://archive.org/download/e2e-labeled/e2e.mp3', '2026-12-04T20:00:00Z', 'text/vtt');
INSERT OR IGNORE INTO transcript (
  artifact_id, artifact_version_id, segments, model
) VALUES
  ('artifact_01m9v650r0f96k8pdtpw9xzmqa', 'artifact_version_01m9v65kanbr8k8pdtpw9xzmqa', '[[0,"The meeting will come to order."]]', 'mlx-community/cohere-transcribe-2.0-8bit'),
  ('artifact_01m9v650r0f98k8pdtpw9xzmqa', 'artifact_version_01m9v65kanbt8k8pdtpw9xzmqa', '[[0,"The meeting will come to order.",1]]', 'mlx-community/cohere-transcribe-2.0-8bit');
INSERT OR IGNORE INTO transcription_job (
  youtube_id, workflow_id, status, engine, model, archive_item, audio_file,
  audio_seconds, started_at, finished_at
) VALUES
  ('e2eUnlabeled', '', 'done', 'worker', 'mlx-community/cohere-transcribe-2.0-8bit', 'e2e-unlabeled', 'e2e.mp3', 600, '2026-12-04T19:00:00Z', '2026-12-04T20:00:00Z'),
  ('e2eLabeled', '', 'done', 'worker', 'mlx-community/cohere-transcribe-2.0-8bit', 'e2e-labeled', 'e2e.mp3', 600, '2026-12-04T19:00:00Z', '2026-12-04T20:00:00Z');
INSERT OR IGNORE INTO transcription_worker (
  id, name, token_hash, created_at
) VALUES
  ('transcription_worker_01m9v65kanbs8k8pdtpw9xzmqa', 'E2E Test Mac Seeded', 'e2e-seeded-worker', '2026-12-04T19:00:00Z');

INSERT OR IGNORE INTO auth_device_code (
  id, device_code, user_code, user_id, expires_at, status, last_polled_at,
  polling_interval, client_id, scope
) VALUES
  (
    'e2e-expired-device', 'e2e-expired-device-code', 'EXPIRED', NULL,
    '2000-01-01T00:00:00.000Z', 'pending', NULL, NULL,
    'open-minutes-transcription-worker', NULL
  ),
  (
    'e2e-unknown-client-device', 'e2e-unknown-client-device-code',
    'UNKNOWN', NULL, '2099-01-01T00:00:00.000Z', 'pending', NULL, NULL,
    'unknown-client', NULL
  );

INSERT OR IGNORE INTO job_run (
  id, kind, status, trigger, target_id, requested_by, dedup_key, summary,
  error, queued_at, started_at, finished_at
) VALUES
  (
    'job_run_01m9v65n82eb490q55dpm29x4b',
    'import', 'failed', 'manual', 'source_01m9p2hwsaf1w89wtypbqdrsj0',
    (SELECT id FROM auth_user WHERE email = 'e2e-admin@example.org'),
    'e2e:failed-import',
    '{"meetingsListed":3,"meetingsFailed":2}',
    'Seeded source failure: timeout talking to the government site',
    '2026-12-13T10:00:00Z', '2026-12-13T10:00:05Z', '2026-12-13T10:02:00Z'
  ),
  (
    'job_run_01m9v65n84fweb3jmw6m7y1x43',
    'transcription', 'queued', 'manual', 'meeting_01m9v650r0fwr88dhb0fvs70rg',
    (SELECT id FROM auth_user WHERE email = 'e2e-admin@example.org'),
    'transcription:meeting_01m9v650r0fwr88dhb0fvs70rg',
    '{}', NULL, '2026-12-14T12:00:00Z', NULL, NULL
  ),
  (
    'job_run_01m9v65n84eg5a947rzshbc2qw',
    'transcription', 'failed', 'manual', 'meeting_01m9v650r0fjrvprh1e5hf515k',
    (SELECT id FROM auth_user WHERE email = 'e2e-admin@example.org'),
    'transcription:meeting_01m9v650r0fjrvprh1e5hf515k',
    '{"outcome":"unavailable","stage":"audio"}',
    'Seeded transcription failure: no usable audio was found',
    '2026-12-13T11:00:00Z', '2026-12-13T11:00:02Z', '2026-12-13T11:00:05Z'
  ),
  (
    'job_run_01m9v65n84f8nvv04me3ntswvr',
    'transcription', 'succeeded', 'manual', 'meeting_01m9nx1hnafqv8dves3c34zq0m',
    (SELECT id FROM auth_user WHERE email = 'e2e-admin@example.org'),
    'transcription:meeting_01m9nx1hnafqv8dves3c34zq0m',
    '{"outcome":"transcription","meetings":1,"model":"@cf/openai/whisper-large-v3-turbo"}',
    NULL, '2026-12-04T08:00:00Z', '2026-12-04T08:00:01Z', '2026-12-04T08:05:00Z'
  ),
  (
    'job_run_01m9v65n84feeb7daahn9fnsbz',
    'transcript_scan', 'partial', 'schedule', NULL, NULL,
    'e2e:failed-scan',
    '{"captions":{"checked":3,"imported":1,"failed":1},"whisper":{"started":[],"paused":"paused: approaching the monthly transcription cap"}}',
    '1 caption lookup failed',
    '2026-12-13T09:00:00Z', '2026-12-13T09:00:01Z', '2026-12-13T09:03:00Z'
  ),
  (
    'job_run_01m9v65n84ejm8cshn1cpcjfms',
    'link_check', 'succeeded', 'schedule', NULL, NULL,
    'e2e:succeeded-links',
    '{"checked":4,"broken":0,"archived":2,"saveRequests":1,"errorCount":0,"errors":[]}',
    NULL, '2026-12-13T08:00:00Z', '2026-12-13T08:00:01Z', '2026-12-13T08:01:00Z'
  ),
  -- Runs that only the Activity detail spec acts on: a failed import to retry
  -- and a queued import to cancel, each for a disabled source that no other
  -- spec imports.
  (
    'job_run_01m9v65n86fa2t9xq3c7k4r8w0',
    'import', 'failed', 'manual', 'source_01m9p2hwsheyatn14ev3dce6r0',
    (SELECT id FROM auth_user WHERE email = 'e2e-admin@example.org'),
    'e2e:retry-import',
    '{"meetingsListed":0,"meetingsFailed":0}',
    'Seeded retry failure: the listing page was missing',
    '2026-12-12T10:00:00Z', '2026-12-12T10:00:05Z', '2026-12-12T10:01:00Z'
  ),
  (
    'job_run_01m9v65n86gc5d2yb7e9m3s1h4',
    'import', 'queued', 'manual', 'source_01m9p2hwshe29vkg36q3t3t62n',
    (SELECT id FROM auth_user WHERE email = 'e2e-admin@example.org'),
    'e2e:cancel-import',
    '{}', NULL, '2026-12-12T11:00:00Z', NULL, NULL
  );

-- A run that stopped reporting: its deadline passed long ago, so the
-- Overview shows it as stuck and the run page offers Mark failed.
INSERT OR IGNORE INTO job_run (
  id, kind, status, trigger, dedup_key, summary, queued_at, started_at,
  heartbeat_at, deadline_at, log
) VALUES (
  'job_run_01m9v65n88hd6e3zc8f0n4t2j5',
  'notices', 'running', 'schedule', 'e2e:stuck-notices', '{}',
  '2026-12-12T12:00:00Z', '2026-12-12T12:00:01Z', '2026-12-12T12:00:01Z',
  '2026-12-12T12:30:00Z',
  '[{"at":"2026-12-12T12:00:01Z","level":"info","message":"Seeded: sending notices"}]'
);
