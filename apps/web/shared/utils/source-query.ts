/**
 * The admin sources list's filters (issue #144), read from the page's GET
 * form and passed to its API, so a filtered list has a link of its own.
 */

/** How a source is doing, as the list filters it, with each label. */
export const sourceHealths = [
  ["failing", "Last run failed"],
  ["alert", "Alert open"],
  ["off", "Turned off"],
  ["never", "Never run"],
  ["healthy", "Healthy"],
] as const;

export type SourceHealthChoice = (typeof sourceHealths)[number][0];

/** The sources list's filters, each empty when not set. */
export interface SourceQuery {
  /** Part of a source's name. */
  q: string;
  plugin: string;
  /** A jurisdiction TypeID. */
  place: string;
  health: SourceHealthChoice | "";
  page: number;
}

const PLUGIN_ID = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const JURISDICTION_ID = /^jurisdiction_[0-9a-z]{26}$/u;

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
 * Parses the sources list's GET form or API query.
 * @param source Raw query values from the route or request.
 * @returns The filters and a 1-based page.
 */
export function parseSourceQuery(
  source: Record<string, unknown> = {},
): SourceQuery {
  const plugin = firstText(source.plugin);
  const place = firstText(source.place);
  const health = firstText(source.health);
  const rawPage = Number(firstText(source.page) || 1);
  return {
    q: firstText(source.q).slice(0, 100),
    plugin: PLUGIN_ID.test(plugin) ? plugin : "",
    place: JURISDICTION_ID.test(place) ? place : "",
    health: sourceHealths.find(([value]) => value === health)?.[0] ?? "",
    page: Number.isFinite(rawPage) ? Math.max(1, Math.trunc(rawPage)) : 1,
  };
}

/**
 * Writes filters back as a query, leaving out what isn't set.
 * @param query The filters.
 * @returns Query parameters for a link or a fetch.
 */
export function sourceQueryParams(query: SourceQuery): Record<string, string> {
  const params: Record<string, string> = {};
  if (query.q) params.q = query.q;
  if (query.plugin) params.plugin = query.plugin;
  if (query.place) params.place = query.place;
  if (query.health) params.health = query.health;
  if (query.page > 1) params.page = String(query.page);
  return params;
}
