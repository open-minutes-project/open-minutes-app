import {
  parseTypeId,
  search,
  type SearchParams,
  type ArtifactType,
} from "@pma/db";

const types = new Set([
  "agenda",
  "packet",
  "minutes",
  "attachment",
  "video",
  "audio",
  "transcript",
]);

/**
 * Check actual local calendar dates, including the day of month.
 * @param date An optional search boundary.
 * @returns Whether to reject it.
 */
function invalidDate(date: string | undefined) {
  return (
    date !== undefined &&
    (!/^[1-9]\d{3}-\d{2}-\d{2}$/u.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date)
  );
}

/**
 * Validate search filters before applying the public query.
 * @param values Known keys and trimmed values.
 * @returns Database search parameters.
 */
function filters(values: Record<string, string>): SearchParams {
  const {
    q,
    body,
    jurisdiction,
    meeting,
    from,
    to,
    type,
    sort,
    page,
    transcript,
  } = values;
  if (
    !q ||
    invalidDate(from) ||
    invalidDate(to) ||
    (from && to && from > to) ||
    (type && !types.has(type)) ||
    (sort && sort !== "newest" && sort !== "relevance") ||
    (transcript && transcript !== "yes" && transcript !== "no") ||
    (body && !parseTypeId(body, "body")) ||
    (meeting && !parseTypeId(meeting, "meeting")) ||
    (jurisdiction && !parseTypeId(jurisdiction, "jurisdiction"))
  )
    throw createError({
      statusCode: 400,
      statusMessage: "Missing query or invalid search filter",
    });
  return {
    query: q,
    bodyId: body,
    jurisdictionId: jurisdiction,
    meetingId: meeting,
    from,
    to,
    artifactType: type as ArtifactType | undefined,
    transcript:
      transcript === "yes" || transcript === "no" ? transcript : undefined,
    sort: sort === "newest" ? "newest" : "relevance",
    page: Number(page ?? 1),
  };
}
const keys = [
  "q",
  "body",
  "jurisdiction",
  "meeting",
  "from",
  "to",
  "type",
  "sort",
  "page",
  "transcript",
];

export default defineEventHandler(async (event) => {
  const params = filters(publicQuery(event, keys));
  const data = await search(useDb(event), params);
  const origin = siteOrigin(event);
  return {
    page: data.page,
    pages: data.pages,
    total: data.total,
    meetings: data.meetings,
    coverage: data.coverage,
    groups: data.groups.map(({ meeting: m, matches, results }) => {
      const path = meetingPath(m);
      return {
        meeting: {
          id: m.id,
          title: m.displayTitle,
          startAt: m.startAt,
          startTimeUnknown: m.startTimeUnknown,
          timeZone: m.timeZone,
          url: origin + path,
        },
        matches,
        results: results.map((r) => {
          const link = resultLinks(r, path, params.query);
          return {
            id: r.id,
            kind: r.kind,
            type: r.artifactType,
            title: r.title.map((s) => s.text).join(""),
            excerpt: r.excerpt?.map((s) => s.text).join("") ?? null,
            provenance: r.provenance,
            start: r.passage?.start ?? null,
            url: origin + link.path,
            recordingUrl: link.recordingUrl,
          };
        }),
      };
    }),
  };
});
