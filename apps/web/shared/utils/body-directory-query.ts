/**
 * Normalizes the public body directory's query string. Shared so the page and
 * `/api/bodies` use the same search, dissolved and page contract.
 */

/** Longest search text accepted by the body directory. */
export const bodyDirectorySearchMaxLength = 200;

/** Normalized query parameters for the public body directory. */
export interface BodyDirectoryQuery {
  query: string;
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
 * Parses the body directory's plain GET form or API query.
 * @param source Raw query values from the route or request.
 * @returns The search, dissolved choice and normalized 1-based page.
 */
export function parseBodyDirectoryQuery(
  source: Record<string, unknown> = {},
): BodyDirectoryQuery {
  const query = firstText(source.q).slice(0, bodyDirectorySearchMaxLength);
  const dissolved = firstText(source.dissolved).toLowerCase();
  const rawPage = Number(firstText(source.page) || 1);
  const page = Number.isFinite(rawPage) ? Math.max(1, Math.trunc(rawPage)) : 1;
  return {
    query,
    includeDissolved: ["1", "true", "on", "yes"].includes(dissolved),
    page,
  };
}
