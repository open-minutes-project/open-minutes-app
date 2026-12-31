import { findSavedSearch } from "@pma/db";

/**
 * Whether the signed-in person has saved a search. Takes the search page's
 * parameters, and ignores the ones that aren't saved.
 * @param event The current request.
 * @returns `saved`.
 */
export default defineEventHandler(async (event) => {
  const user = await searchesOwner(event);
  const search = readSearchQuery(getQuery(event));
  const id = await findSavedSearch(useDb(event), user.id, search);
  return { saved: id !== null };
});
