/**
 * Normalizes the admin Activity page's query string (issue #144). Shared so
 * the page's filters and `/api/admin/activity` use the same choices. Unknown
 * values are dropped rather than rejected, so an old or hand-edited link
 * still opens.
 */

/** The kind filter's choices: a job kind, and its label. */
export const activityKinds = [
  ["import", "Imports"],
  ["transcription", "Transcriptions"],
  ["transcript_scan", "Transcript searches"],
  ["link_check", "Link checks"],
  ["backfill", "Backfills"],
  ["recording_match", "Recording matches"],
  ["districtview_match", "DistrictView matches"],
  ["caption_lookup", "Caption lookups"],
  ["wayback", "Internet Archive lookups"],
  ["alerts", "Source alerts"],
  ["notices", "Subscriber notices"],
] as const;

/** The status filter's choices. Some stand for more than one status. */
export const activityStatuses = [
  ["active", "Queued or running"],
  ["stuck", "Stuck"],
  ["problems", "Failed or partly failed"],
  ["queued", "Queued"],
  ["running", "Running"],
  ["succeeded", "Succeeded"],
  ["partial", "Partly failed"],
  ["failed", "Failed"],
  ["cancelled", "Cancelled"],
  ["paused", "Paused"],
] as const;

/** The trigger filter's choices. */
export const activityTriggers = [
  ["schedule", "Scheduled"],
  ["manual", "Started by an admin"],
] as const;

/** The time filter's choices, by how far back they reach. */
export const activitySince = [
  ["1h", "Last hour"],
  ["24h", "Last day"],
  ["7d", "Last week"],
  ["30d", "Last 30 days"],
] as const;

/** How far back each time choice reaches, in hours. */
export const activitySinceHours: Record<ActivitySince, number> = {
  "1h": 1,
  "24h": 24,
  "7d": 24 * 7,
  "30d": 24 * 30,
};

export type ActivityKind = (typeof activityKinds)[number][0];
export type ActivityStatus = (typeof activityStatuses)[number][0];
export type ActivityTrigger = (typeof activityTriggers)[number][0];
export type ActivitySince = (typeof activitySince)[number][0];

/** The Activity page's filters, each empty when not set. */
export interface ActivityQuery {
  kind: ActivityKind | "";
  status: ActivityStatus | "";
  trigger: ActivityTrigger | "";
  /** A source or meeting TypeID. */
  target: string;
  /** A job run TypeID, to list only that run's parts. */
  parent: string;
  since: ActivitySince | "";
  page: number;
}

/** A TypeID, as targets and runs are named. */
const TYPE_ID = /^[a-z_]+_[0-9a-z]{26}$/u;

/**
 * Reads the first string value from a query parameter.
 * @param value The raw value; repeated parameters arrive as an array.
 * @returns The trimmed first value, or `""` when missing.
 */
function firstText(value: unknown): string {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first.trim() : "";
}

/**
 * Picks a value from a list of choices.
 * @param choices The allowed values and their labels.
 * @param value The raw value.
 * @returns The value if allowed, else `""`.
 */
function pick<T extends string>(
  choices: readonly (readonly [T, string])[],
  value: unknown,
): T | "" {
  const text = firstText(value);
  return choices.find(([choice]) => choice === text)?.[0] ?? "";
}

/**
 * Parses the Activity page's GET form or API query.
 * @param source Raw query values from the route or request.
 * @returns The filters and a 1-based page.
 */
export function parseActivityQuery(
  source: Record<string, unknown> = {},
): ActivityQuery {
  const target = firstText(source.target);
  const parent = firstText(source.parent);
  const rawPage = Number(firstText(source.page) || 1);
  return {
    kind: pick(activityKinds, source.kind),
    status: pick(activityStatuses, source.status),
    trigger: pick(activityTriggers, source.trigger),
    target: TYPE_ID.test(target) ? target : "",
    parent: TYPE_ID.test(parent) ? parent : "",
    since: pick(activitySince, source.since),
    page: Number.isFinite(rawPage) ? Math.max(1, Math.trunc(rawPage)) : 1,
  };
}

/**
 * Writes filters back as a query, leaving out what isn't set.
 * @param query The filters.
 * @returns Query parameters for a link or a fetch.
 */
export function activityQueryParams(
  query: ActivityQuery,
): Record<string, string> {
  const params: Record<string, string> = {};
  if (query.kind) params.kind = query.kind;
  if (query.status) params.status = query.status;
  if (query.trigger) params.trigger = query.trigger;
  if (query.target) params.target = query.target;
  if (query.parent) params.parent = query.parent;
  if (query.since) params.since = query.since;
  if (query.page > 1) params.page = String(query.page);
  return params;
}
