# Local transcription workers may fetch public YouTube audio

The automatic transcription pipeline still prefers an Internet Archive MP3, and
Cloudflare Workers still do not run `yt-dlp` or download from YouTube. On
2026-12-14, issue #130 expanded only the policy for an `omp-transcribe` worker
that an admin installs and runs on their own Mac. This complements ADR 0013's
rule that the app keeps transcript text and no copy of the recording.

## Decision

- A transcription job records its audio source as `archive` or `youtube`.
  Archive jobs name the item and MP3; YouTube jobs carry neither field.
- Workers AI and Cohere jobs remain Archive-only. When the `worker` engine is
  selected, automatic scheduling and an admin's meeting-page request may queue a
  public YouTube recording whose Archive lookup found no usable MP3. When an
  Archive MP3 exists, selection and worker claiming both prefer it.
- A worker advertises the sources it supports when claiming work. Absent or
  empty capabilities mean Archive-only, so already-installed workers keep their
  existing behavior and skip YouTube jobs. An updated worker accepts both the
  old Archive response and the new source-discriminated response.
- The server owns the source and writes the canonical YouTube watch URL only
  after an updated worker returns its transcript. Results keep the model and
  source URL, and existing Archive transcripts keep their Archive provenance.
- The Mac worker uses `yt-dlp` for one validated 11-character public video ID,
  with playlist handling disabled, local `yt-dlp` configuration ignored, and no
  shell. It refuses playlists, private or members-only videos, and other content
  YouTube will not serve publicly. It uses no cookies or account credentials and
  does not retry a refused item through another URL.
- Audio, partial downloads, and converted chunks stay in the job's temporary
  directory. The raw media is deleted after chunking and the whole directory is
  removed after success or failure. Workers keep processing one job at a time.
- An installed worker upgrades by pulling the repository and rerunning its
  existing setup command. This reuses a valid credential, reinstalls the stable
  environment with `yt-dlp`, and restarts the LaunchAgent.

## Consequences

- New public meetings can be transcribed before the Internet Archive mirrors
  them, and an admin can request that work from the meeting page even though the
  cloud engines cannot process the recording.
- `yt-dlp`, YouTube's delivery, and the applicable terms remain an operational
  risk on the admin's own computer. The narrow public-video path and absent
  authentication limit this worker to records already published for public
  viewing; it is not permission to archive or redistribute the media.
- Existing workers continue claiming Archive jobs while updated workers
  negotiate the new capability. A live deployment applies the migration, then
  deploys the new web API before the updated ingest Worker so the previous API
  never claims a YouTube job. The first deployment still creates ingest first
  because the web app binds its service.
