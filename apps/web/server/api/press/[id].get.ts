import { listPressCoverage } from "@pma/db";

/**
 * Press coverage of a meeting (and its agenda items), body or person. News
 * articles, not official records: shown apart from them.
 * @param event The current request; `id` is a meeting, body or person TypeID.
 * @returns The articles, newest first; empty for anything else.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  return await listPressCoverage(useDb(event), id);
});
