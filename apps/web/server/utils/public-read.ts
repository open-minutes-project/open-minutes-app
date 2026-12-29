import type { H3Event } from "h3";

/**
 * Enforce the documented parameters instead of silently dropping filters.
 * @param event API request.
 * @param keys Supported keys.
 * @returns Single values with whitespace trimmed.
 */
export function publicQuery(event: H3Event, keys: string[]) {
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(getQuery(event))) {
    if (
      !keys.includes(key) ||
      typeof value !== "string" ||
      !value.trim() ||
      value.length > 200
    )
      throw createError({
        statusCode: 400,
        statusMessage: "Invalid query parameter",
      });
    values[key] = value.trim();
  }
  if (
    values.page &&
    (!/^[1-9]\d{0,2}$/u.test(values.page) || Number(values.page) > 500)
  )
    throw createError({
      statusCode: 400,
      statusMessage: "Use page 1 through 500",
    });
  if (values.year && !/^[1-9]\d{3}$/u.test(values.year))
    throw createError({
      statusCode: 400,
      statusMessage: "Use a four-digit year",
    });
  return values;
}

/**
 * Return the same error for malformed and missing identifiers.
 * @param record Public resource, if found.
 * @returns The requested resource.
 */
export function publicRecord<T>(record: T | null | undefined): T {
  if (record === null || record === undefined)
    throw createError({ statusCode: 404, statusMessage: "Record not found" });
  return record;
}
