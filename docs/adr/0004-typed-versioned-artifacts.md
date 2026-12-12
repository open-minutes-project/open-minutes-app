# Artifacts are typed, and every retrieval that differs is a new version

An **Artifact** is one published record of a meeting, such as its agenda or its
minutes. It has a `type`: `agenda`, `packet`, `minutes`, `attachment`, `video`,
`audio`, `transcript`. It belongs to a meeting and, optionally, an agenda item
(staff reports) or a body (a joint session's separate agenda). A meeting can
have several artifacts of one type, ordered by `sequence` (a recording split in
two). The body's own label ("notes", "summary minutes") is kept as the title;
the type is normalized.

An **ArtifactVersion** is one retrieved state of an artifact: source URL,
retrieved-at time, media type, byte size, SHA-256 content hash, and the R2 key
of the cached copy when there is one. A retrieval with a new hash or a new URL
adds a version; versions are never overwritten. Minutes carry a `stage` (`draft`
or `approved`), so approved minutes are a new version of the same artifact, not
a new artifact. Video has no hash (we don't store video), so a re-hosted
recording shows up as a new URL version. Transcripts carry an `origin`
(`official`, `platform_captions`, `machine`) so machine text is never shown as a
government record.

## Considered Options

- **Columns on the meeting** (`agenda_url`, `minutes_url`, as Council Data
  Project does): no history, one of each, no room for attachments.
- **Separate `draft_minutes` type** (as PLAN.md's list suggests): splits one
  document's history across two artifacts; coverage would need to treat them as
  one anyway.
- **Untyped links** (City Scrapers, OCD documents/media): can't measure coverage
  by type.

## Consequences

Content hashes let the importer skip unchanged documents and detect silent
edits. Version rows grow D1 storage over time (PLAN.md flags the size limit);
the bytes themselves live in R2.
