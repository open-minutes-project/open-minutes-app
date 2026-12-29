import { meetingDownloads } from "@pma/db";

export default defineEventHandler(async (event) => {
  publicQuery(event, []);
  const origin = siteOrigin(event);
  const parts = await meetingDownloads(useDb(event));
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    scope:
      "All archived meetings, grouped by UTC start year and meeting ID. Includes scheduled and cancelled meetings. Records and transcripts may be incomplete.",
    refresh:
      "Generated on request from current records. Files can change independently. Save the index and files together. Refresh the index on HTTP 409.",
    license:
      "CC BY. Credit Open Minutes Project and link to the meeting URL. Linked publisher files, media and third-party articles are outside this license.",
    documentation: origin + "/v1/",
    count: parts.reduce((sum, p) => sum + p.count, 0),
    files: parts.map((p) => ({
      year: p.year,
      first: p.first,
      last: p.last,
      count: p.count,
      url:
        origin +
        `/v1/downloads/meetings?year=${p.year}&first=${p.first}&last=${p.last}&count=${p.count}`,
    })),
  };
});
