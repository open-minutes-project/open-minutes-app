# No copies of records; transcripts come first

Until now the import copied every non-video record (agendas, packets, minutes,
attachments, Zoom transcripts) into the R2 bucket `public-meetings-documents`,
keyed by SHA-256, and the site served the copy at `/documents/{versionId}` when
the publisher's link broke (#21).

Hunter reversed that on 2026-12-14: the app keeps no copies of documents or
media. It links the publisher's original and the Internet Archive's copy where
one exists. And the meeting's transcript is its primary content; every other
record is secondary. A meeting without a transcript gets one transcribed from
its audio.

## Decision

- **No copies.** Imports still download a document, but only to hash it, so a
  file changed at the same URL (draft minutes replaced by approved ones) still
  becomes a new version (ADR 0004). The bytes are dropped once hashed.
  `artifact_version.r2_key` is no longer written.
- **Two links per record.** The publisher's link, and the Wayback Machine's
  snapshot beside it whenever one exists, not only once the link breaks. The
  hourly link-check job looks up every link's snapshot and asks Save Page Now to
  capture working links it has none of (three a run anonymously, more with the
  optional `ARCHIVE_ORG_KEYS` secret), then looks again a day later. Recordings
  (YouTube, Zoom) are never sent to it.
- **Transcripts are text in D1.** Every source of transcripts (Zoom WebVTT,
  Internet Archive captions, DistrictView, Whisper) is parsed into `transcript`
  rows, which the search index and the meeting page read. The caption file
  itself isn't kept.
- **Retiring the bucket.** Hunter chose to delete what was stored. Before
  deleting, the ingest Worker parses the transcripts that only existed as files
  (Happy Valley's Zoom transcripts, whose recordings Zoom deletes after about a
  year) into D1, then empties the bucket. Done 2026-12-14: 23 Zoom transcripts
  saved as text, every object deleted; the binding and the bucket were then
  removed.
- **Audio** is still never stored: Whisper reads it in byte ranges from where
  it's published (ADR 0010 governs how it's fetched).

## Consequences

- If a publisher removes a record the Wayback Machine never captured, the app
  can't show it. Asking for a save when a record first appears narrows that
  window.
- R2 now holds only raw plugin payloads (web pages and JSON the plugins read)
  and DistrictView's extracted transcript text, which re-runs and backfills
  need.
- Supersedes the document-cache parts of #21 and PLAN.md's "cached copies".
