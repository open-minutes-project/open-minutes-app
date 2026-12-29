/**
 * A public body's meetings for the same month as its HTML page.
 * @param event The request with the body ID and optional year and month.
 * @returns Markdown with links to other available years.
 */
export default defineEventHandler(async (event) => {
  const body = await requireFeedBody(event);
  const schedule = await bodySchedule(event);
  const { upcoming, shown, past } = schedule;
  const origin = siteOrigin(event);
  const url = origin + bodyPath(body);
  const lines = [
    `# ${markdownText(body.name)}`,
    url,
    body.id,
    markdownLink(
      body.jurisdiction.name,
      origin + jurisdictionPath(body.jurisdiction),
    ),
    body.timeZone,
  ];
  if (body.description) lines.push(markdownText(body.description));
  if (body.url) lines.push(markdownLink("Official site", body.url));
  lines.push(
    markdownLink("Record coverage", `${origin}/bodies/${body.id}/coverage`),
    ...scheduleLinks(schedule, `${origin}/bodies/${body.id}/record.md`),
  );
  const row = (m: (typeof upcoming)[number]) =>
    `- ${markdownWhen(m)} — ${markdownLink(m.displayTitle, origin + m.path)}`;
  if (upcoming.length > 0)
    lines.push("## Upcoming meetings", upcoming.map((m) => row(m)).join("\n"));
  if (shown)
    lines.push(
      `## Past meetings in ${shown.year}-${String(shown.month).padStart(2, "0")}`,
      past.map((m) => row(m)).join("\n"),
    );
  if (!shown && upcoming.length === 0) lines.push("No meetings on file.");
  setResponseHeader(event, "content-type", "text/markdown; charset=utf-8");
  return lines.join("\n\n") + "\n";
});

/**
 * Navigate all other months without guessing dates.
 * @param schedule The currently selected month and available dates.
 * @param url Body Markdown address.
 * @returns Links to every year and the selected year's months.
 */
function scheduleLinks(
  schedule: Awaited<ReturnType<typeof bodySchedule>>,
  url: string,
) {
  const { years, months, shown } = schedule;
  if (!shown) return [];
  const yearLinks = years.map((y) =>
    markdownLink(String(y.year), `${url}?year=${y.year}`),
  );
  const monthLinks = months.map((m) =>
    markdownLink(String(m.month), `${url}?year=${m.year}&month=${m.month}`),
  );
  return [
    "Past years: " + yearLinks.join(", "),
    `Months in ${shown.year}: ` + monthLinks.join(", "),
  ];
}
