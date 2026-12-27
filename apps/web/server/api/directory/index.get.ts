import { findPlaces, getMeta } from "@pma/db";

import { parseFindQuery } from "../../../shared/utils/find-query.ts";

/**
 * Looks up government names without enabling tracking or reading viewer state.
 * @param event Public name, state, type and page filters; `show=places`
 *   keeps only places with records here.
 * @returns One page with canonical paths where we have coverage.
 */
export default defineEventHandler(async (event) => {
  const filters = parseFindQuery(getQuery(event));
  const db = useDb(event);
  const [page, release] = await Promise.all([
    findPlaces(db, {
      q: filters.query,
      state: filters.state,
      kind: filters.kind,
      page: filters.page,
      localOnly: filters.show === "places",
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
