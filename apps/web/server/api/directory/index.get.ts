import { findPlaces, getMeta } from "@pma/db";

/**
 * Looks up government names without enabling tracking or reading viewer state.
 * @param event Public name, state, type and page filters.
 * @returns One page with canonical paths where we have coverage.
 */
export default defineEventHandler(async (event) => {
  const params = getQuery(event);
  const value = (key: string) =>
    typeof params[key] === "string" ? params[key].trim() : "";
  const db = useDb(event);
  const [page, release] = await Promise.all([
    findPlaces(db, {
      q: value("q"),
      state: value("state").toLowerCase(),
      kind: value("kind"),
      page: Number(value("page")),
    }),
    getMeta(db, "directory_release"),
  ]);
  if (!release) {
    setResponseHeader(event, "cache-control", "no-store");
    throw createError({
      statusCode: 503,
      statusMessage: "The government directory is not loaded yet",
    });
  }
  return {
    ...page,
    release,
    rows: page.rows.map((row) =>
      Object.assign(row, {
        path: row.jurisdictionId
          ? jurisdictionPath({ id: row.jurisdictionId, name: row.name })
          : null,
      }),
    ),
  };
});
