import { findPath, parseFindQuery } from "../../../shared/utils/find-query.ts";

/**
 * The list of public bodies moved to `/find`; old links keep their filters.
 * @param event The current request.
 * @returns A permanent redirect.
 */
export default defineEventHandler((event) =>
  sendRedirect(
    event,
    findPath({ ...parseFindQuery(getQuery(event)), show: "bodies" }),
    301,
  ),
);
