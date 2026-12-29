/**
 * The finder's query string, shared so `/find`, its APIs and the redirects
 * from the pages it replaced agree on one set of filters.
 */

/** Longest search text the finder accepts. */
export const findSearchMaxLength = 200;

/**
 * What `/find` lists: both kinds of result, only the public bodies here, or
 * only the places with records here.
 */
export type FindView = "all" | "bodies" | "places";

/** The finder's normalized filters. */
export interface FindQuery {
  show: FindView;
  query: string;
  /** Lowercase two-letter state code, or `""` for every state. */
  state: string;
  /** Type of place, or `""` for any type. */
  kind: string;
  includeDissolved: boolean;
  page: number;
}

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
 * Parses the finder's plain GET form or an API query.
 * @param source Raw query values from the route or request.
 * @returns The normalized filters, with a 1-based page.
 */
export function parseFindQuery(
  source: Record<string, unknown> = {},
): FindQuery {
  const show = firstText(source.show);
  const dissolved = firstText(source.dissolved).toLowerCase();
  const rawPage = Number(firstText(source.page) || 1);
  return {
    show: show === "bodies" || show === "places" ? show : "all",
    query: firstText(source.q).slice(0, findSearchMaxLength),
    state: firstText(source.state).toLowerCase(),
    kind: firstText(source.kind),
    includeDissolved: ["1", "true", "on", "yes"].includes(dissolved),
    page: Number.isFinite(rawPage) ? Math.max(1, Math.trunc(rawPage)) : 1,
  };
}

/**
 * Query parameters for some filters, leaving out any at their default.
 * @param filters The filters to apply.
 * @returns Parameters for `/find`, `/api/directory` or `/api/bodies`.
 */
export function findParams(
  filters: Partial<FindQuery> = {},
): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.show && filters.show !== "all") params.show = filters.show;
  if (filters.query) params.q = filters.query;
  if (filters.state) params.state = filters.state;
  if (filters.kind) params.kind = filters.kind;
  if (filters.includeDissolved) params.dissolved = "1";
  if (filters.page && filters.page > 1) params.page = String(filters.page);
  return params;
}

/**
 * The finder's address for some filters. Browse, at `/find`, opens with every
 * place that has records here, so the unfiltered list of them is that page.
 * @param filters The filters to apply.
 * @returns A path such as `/find?show=bodies&q=council`.
 */
export function findPath(filters: Partial<FindQuery> = {}): string {
  const { show, query, state, kind } = filters;
  if (show === "places" && !query && !state && !kind) return "/find";
  const search = new URLSearchParams(findParams(filters)).toString();
  return search ? `/find?${search}` : "/find";
}
