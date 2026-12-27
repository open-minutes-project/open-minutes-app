import { findPath, parseFindQuery } from "../../../shared/utils/find-query.ts";

/**
 * The list of places moved to `/find`; old links keep their filters. The old
 * page named its search text `find`.
 * @param event The current request.
 * @returns A permanent redirect.
 */
export default defineEventHandler((event) => {
  const { find, kind } = getQuery(event);
  return sendRedirect(
    event,
    findPath({ ...parseFindQuery({ q: find, kind }), show: "places" }),
    301,
  );
});
