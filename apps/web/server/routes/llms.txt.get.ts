/**
 * Public research guide. Keep the examples independent of any one deployment's
 * records and use the same canonical origin as the sitemap.
 * @param event The current request.
 * @returns A plain text guide with absolute links.
 */
export default defineEventHandler((event) => {
  const origin = siteOrigin(event);
  setResponseHeaders(event, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "public, max-age=3600",
  });
  return `# Open Minutes Project

> Research local government meetings without signing in. A jurisdiction is a government, such as a city. A public body is a group that meets, such as its council. Each meeting brings together the available records, including agendas, minutes, recordings and transcripts.

## Start here

- [Public API documentation](${origin}/v1/) for read-only JSON queries
- [Bulk downloads](${origin}/v1/downloads) for dated JSON files by year
- [Search records](${origin}/search)
- [Find jurisdictions](${origin}/find?show=places)
- [Browse public bodies](${origin}/find?show=bodies)
- [XML sitemap index](${origin}/sitemap.xml)

For Markdown, follow the text/markdown alternate link on each body or meeting page. Use /bodies/{body ID}/record.md?year={year}&month={month} for a month of past meetings or /meetings/{meeting ID}/record.md for one meeting with all its transcripts.

Body pages link to RSS feeds of updates, iCalendar feeds of meetings and coverage details. Check which meetings and records are available before drawing conclusions. A search with no matches cannot establish that a topic never came up.

## Example research question

When did a public body discuss a bridge?

1. [Search for bridge in meetings with transcripts](${origin}/search?q=bridge&transcript=yes). Filter by body and local meeting dates to narrow the results.
2. Open a meeting and read the passage in context. Check quotations against the recording. Automatic captions and computer transcripts can contain errors. Preserve speaker uncertainty. A likely or matched name is an inference. Leave unnamed speakers anonymous.
3. Check the published minutes for decisions. An agenda shows what was planned. Follow the source links on the meeting page to verify the record.

## Cite a passage

Use this citation format, replacing each placeholder with the record's details.

{body}, {local meeting date}, {meeting title}, {transcript source}, {time in recording}, [passage]({meeting URL}?transcript={artifact ID}#t-{artifact ID}-{start in milliseconds})

Use the full meeting URL without a query or fragment. Copy the passage link from “Read in context” when available. Keep both the transcript selection and the fragment so readers reach the same words.
`;
});
