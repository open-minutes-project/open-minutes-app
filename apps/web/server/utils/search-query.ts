import type { ArtifactType, SearchParams } from "@pma/db";
import { newSince } from "@pma/db";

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
 * Reads the search page's address: `q`, and optional `body`, `jurisdiction`,
 * `meeting`, `from`, `to` (local dates), `found` (`week`: only records found
 * in the last 7 days), `type` (document type), `transcript` (`yes` or `no`:
 * whether the meeting has a transcript), `sort` (`newest`) and `page`. Unknown
 * filter values are ignored rather than refused, so a stale link still shows
 * results.
 * @param query The query parameters.
 * @returns What to search for.
 */
export function readSearchQuery(query: Record<string, unknown>) {
  const type = text(query.type);
  const hasTranscript = text(query.transcript);
  return {
    query: (text(query.q) ?? "").slice(0, 200),
    bodyId: text(query.body),
    jurisdictionId: text(query.jurisdiction),
    meetingId: text(query.meeting),
    from: date(query.from),
    to: date(query.to),
    foundAfter: text(query.found) === "week" ? newSince() : undefined,
    artifactType:
      type && artifactTypes.has(type) ? (type as ArtifactType) : undefined,
    transcript:
      hasTranscript === "yes" || hasTranscript === "no"
        ? hasTranscript
        : undefined,
    sort: text(query.sort) === "newest" ? "newest" : "relevance",
    page: Math.min(Math.max(Number(text(query.page)) || 1, 1), 500),
  } satisfies SearchParams;
}
