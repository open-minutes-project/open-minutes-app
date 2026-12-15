import { listBodyDirectory } from "@pma/db";

/**
 * Reads one query parameter as trimmed text.
 * @param value The raw value; repeated parameters arrive as an array.
 * @returns The first value, or `undefined` when missing or blank.
 */
function text(value: unknown): string | undefined {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "string") return undefined;
  return first.trim() || undefined;
}

/**
 * Reads whether the dissolved-bodies checkbox was selected.
 * @param value The raw query value.
 * @returns True for common selected values.
 */
function checkbox(value: unknown): boolean {
  const selected = text(value)?.toLowerCase();
  return (
    selected === "1" ||
    selected === "true" ||
    selected === "on" ||
    selected === "yes"
  );
}

/**
 * Reads a positive 1-based page number.
 * @param value The raw query value.
 * @returns The page number, or 1 when missing or invalid.
 */
function pageNumber(value: unknown): number {
  const raw = Number(text(value) ?? 1);
  return Number.isFinite(raw) ? Math.max(1, Math.trunc(raw)) : 1;
}

/**
 * One bounded page of public bodies, ordered by current name. `q` searches
 * body, place and area names; `dissolved=1` includes dissolved bodies; `page`
 * selects a 1-based page of 25.
 * @param event The current request.
 * @returns Matching rows with canonical paths, plus the total and page.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const found = await listBodyDirectory(useDb(event), {
    query: (text(query.q) ?? "").slice(0, 200),
    includeDissolved: checkbox(query.dissolved),
    page: pageNumber(query.page),
  });
  return {
    ...found,
    rows: found.rows.map((row) =>
      Object.assign(row, {
        path: bodyPath(row),
        jurisdiction: Object.assign(row.jurisdiction, {
          path: jurisdictionPath(row.jurisdiction),
        }),
        parent: row.parent
          ? Object.assign(row.parent, { path: bodyPath(row.parent) })
          : null,
      }),
    ),
  };
});
