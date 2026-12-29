const attributionGuide = `## Speaker attribution

A turn's speaker number identifies one voice within this transcript version. Never join speakers across recordings or versions by number. The speakers list and each turn's attribution give the current public label with its status. Keep the status with the name when quoting a turn.

- confirmed means a person verified the identification.
- matched means software found strong agreement between the words and this meeting's records.
- likely means weaker evidence, which can include nearby meetings.
- commenter means a public commenter. Both name and role are null.

A null attribution leaves the voice unidentified. Older transcripts can omit turns entirely. A search excerpt can cross speakers. Read the linked passage before attributing a quote.`;

/**
 * Public reference served with the same release as the API.
 * @param event The incoming request.
 * @returns Markdown documentation.
 */
export default defineEventHandler((event) => {
  setResponseHeader(event, "content-type", "text/markdown; charset=utf-8");
  return `# Open Minutes Project public API v1

Base URL: ${siteOrigin(event)}/v1/
Read-only GET requests. No account or API key required. Use for noncommercial research only. The database is CC BY. Credit Open Minutes Project and link to the cited record. The license allows commercial reuse of the data. It does not cover linked third-party files, recordings or articles.

## Routes

Replace {id} with the full stable ID from a previous result. All data routes return JSON. The url field points to a canonical public page or passage. sourceUrl identifies the original source when known.

- GET jurisdictions?q=portland&page=1 lists jurisdictions by name substring.
- GET jurisdictions/{id}?page=1 returns a jurisdiction and its bodies.
- GET bodies?q=council&state=OR&page=1 searches current bodies by body, place or area. Use a two-letter state code.
- GET bodies/{id} returns a body, its jurisdiction, time zone and last verification.
- GET bodies/{id}/meetings?page=1 includes upcoming and past meetings, newest first. Use hasMore for another page.
- GET bodies/{id}/coverage lists the latest 200 meetings through now and a summary of record availability. Add ?year=2026 for one local calendar year (up to 1000 meetings).
- GET meetings/{id} returns the meeting, agendaItems and records with provenance. Transcript records have type transcript.
- GET meetings/{id}/transcript?artifactId={artifact ID}&page=1 returns 100 passages per page. Omit artifactId for the first transcript. Passage start values are milliseconds into the recording. Cite the passage url and use recordingUrl when available.
- GET search?q=budget&from=2026-01-01&to=2026-12-31 searches meeting and document titles, agenda items and transcripts. Only q is required. Dates are inclusive local dates (YYYY-MM-DD). Optional filters are jurisdiction, body or meeting IDs, transcript=yes or no (meeting has a transcript), type (agenda, minutes, packet, attachment, video, audio or transcript), sort (relevance or newest) and page. Each page groups 10 meetings with up to three matches each. Set meeting to page through 20 matches at a time for one meeting. Check pages and coverage before drawing conclusions from empty results.

## Transcript excerpts

GET meetings/{id}/transcript?artifactId={artifact ID}&start=120000&end=240000 returns two minutes of context around minute three. Supply both offsets as nonnegative integer milliseconds into the recording. Include start and exclude end. The end must be later than the start and at most 600000 ms (ten minutes) after it. Omit both for the full paginated transcript.

The archive has start times only. Each passage covers a 60000 ms interval from its first line for selection purposes. Overlapping passages appear in full, preserving timestamps, speaker turns and citation URLs. Text may extend past either bound. The response echoes range, and total counts passages in that range before pagination. A range with no overlaps returns an empty passages array.

${attributionGuide}

## Bulk downloads

[Download index](${siteOrigin(event)}/v1/downloads) returns JSON with schemaVersion, generatedAt, scope, refresh policy, license and files. Filter files by UTC start year and fetch each url once. Files are generated on request. Save the current files with the index to reproduce your results. On HTTP 409, refresh the index. A missing record cannot establish that a discussion never took place.

Each file has a meetings array. Join bodies and jurisdictions by id. Each record's agendaItemId points to an agenda item when known. Each transcript's artifactId points to a record in the same meeting. Use provenance.versionId to identify the source version. No publisher files, media or press articles are bundled.

## Examples

GET ${siteOrigin(event)}/v1/search?q=budget&type=transcript
Example response excerpt (IDs shortened):
    {"page":1,"pages":1,"groups":[{"meeting":{"id":"meeting_…"},"results":[{"id":"artifact_…","start":60000,"excerpt":"the budget","url":"${siteOrigin(event)}/meetings/…?transcript=artifact_…#t-artifact_…-60000"}]}]}

Use the meeting ID to fetch the meeting. Request its transcript with the matching result ID as artifactId. Verify the text at the given start. Include the meeting date, body, source and passage URL in a citation. Provenance identifies origin, model, versionId, stage and check dates where known. A checked link does not verify a quotation. Null means unavailable or inapplicable. Speaker names marked likely or matched are inferred.

## Limits and errors

Pass each parameter once, up to 200 characters. Pages run from 1 to 500. Lists default to page 1 with 25 records per page unless stated otherwise. Times are ISO 8601 with the meeting's IANA timeZone supplied separately. For example, GET search?page=0 returns HTTP 400 (invalid parameters). Missing records return 404. Writes return 405. Check HTTP status before reading data.
`;
});
