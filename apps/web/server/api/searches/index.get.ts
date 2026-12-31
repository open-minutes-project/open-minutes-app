import { listSavedSearches, maxSavedSearches } from "@pma/db";

/**
 * The signed-in person's saved searches, for their page only.
 * @param event The current request.
 * @returns Each search with the path of its results, and the most an account
 *   can have.
 */
export default defineEventHandler(async (event) => {
  const user = await searchesOwner(event);
  const searches = await listSavedSearches(useDb(event), user.id);
  return {
    max: maxSavedSearches,
    searches: searches.map((search) =>
      Object.assign(search, { path: savedSearchPath(search) }),
    ),
  };
});
