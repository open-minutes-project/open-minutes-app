import {
  search,
  type ArtifactType,
  type SearchParams,
  type SearchResult,
} from "@pma/db";

import { passageHref } from "../../../app/utils/transcript-anchors";

const artifactTypes = new Set<string>([
  "agenda",
  "packet",
  "minutes",
  "attachment",
  "video",
  "audio",
  "transcript",
]);

/**
 * Reads one query parameter as a trimmed string.
 * @param value The raw value; repeated parameters arrive as an array.
 * @returns The first value, or `undefined` when missing or blank.
 */
function text(value: unknown): string | undefined {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "string") return undefined;
  return first.trim() || undefined;
}

/**
 * Reads a `YYYY-MM-DD` date parameter.
 * @param value The raw value.
 * @returns The date, or `undefined` when missing or malformed.
 */
function date(value: unknown): string | undefined {
  const s = text(value);
  return s && /^\d{4}-\d{2}-\d{2}$/u.test(s) && !Number.isNaN(Date.parse(s))
    ? s
    : undefined;
}

/**
 * Where a result opens on its meeting's page.
 * @param result The result.
 * @param meeting The meeting page's path.
 * @param query The words to find in the transcript.
 * @returns The target path, an optional transcript filter and a recording link.
 */
function resultLinks(result: SearchResult, meeting: string, query: string) {
  const { passage } = result;
  if (result.artifactType === "transcript") {
    const transcript = result.id;
    const section = `${meeting}?transcript=${encodeURIComponent(transcript)}#transcript`;
    return {
      path: passage ? passageHref(meeting, transcript, passage.start) : section,
      allMatchesPath: result.excerpt
        ? `${meeting}?${new URLSearchParams({ transcript, find: query })}#transcript`
        : null,
      recordingUrl: passage
        ? recordingHref(passage.youtubeId, passage.start)
        : null,
    };
  }
  const item = result.kind === "agenda_item" ? result.id : result.agendaItemId;
  return {
    path: item ? `${meeting}#${item}` : meeting,
    allMatchesPath: null,
    recordingUrl: null,
  };
}

/**
 * Full-text search over meetings, agenda items, document titles and
 * transcripts, grouped by meeting. Takes
 * `q`, and optional `body`, `jurisdiction`, `meeting`, `from`, `to` (local dates),
 * `type` (document type), `transcript` (`yes` or `no`: whether the meeting
 * has a transcript), `sort` (`newest`) and `page`. Unknown filter values
 * are ignored rather than refused, so a stale link still shows results.
 * @param event The current request.
 * @returns One page of meetings with their best matches, each with the path of
 *   the page to open. With `meeting`, one page of that meeting's matches.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const type = text(query.type);
  const hasTranscript = text(query.transcript);
  const params: SearchParams = {
    query: (text(query.q) ?? "").slice(0, 200),
    bodyId: text(query.body),
    jurisdictionId: text(query.jurisdiction),
    meetingId: text(query.meeting),
    from: date(query.from),
    to: date(query.to),
    artifactType:
      type && artifactTypes.has(type) ? (type as ArtifactType) : undefined,
    transcript:
      hasTranscript === "yes" || hasTranscript === "no"
        ? hasTranscript
        : undefined,
    sort: text(query.sort) === "newest" ? "newest" : "relevance",
    page: Math.min(Math.max(Number(text(query.page)) || 1, 1), 500),
  };
  const found = await search(useDb(event), params);
  return Object.assign(found, {
    groups: found.groups.map((group) => {
      const path = meetingPath(group.meeting);
      return Object.assign(group, {
        path,
        results: group.results.map((r) =>
          Object.assign(r, resultLinks(r, path, params.query)),
        ),
      });
    }),
  });
});
