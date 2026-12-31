import { countMatches, getSavedSearch, newSince } from "@pma/db";

/** Counting stops here, since a common word can match thousands. */
const most = 50;

/**
 * Counts what one of the signed-in person's saved searches found in the last
 * 7 days.
 * @param event The current request.
 * @returns The count, and whether there are more than that.
 */
export default defineEventHandler(async (event) => {
  const user = await searchesOwner(event);
  const db = useDb(event);
  const id = getRouterParam(event, "id") ?? "";
  const search = await getSavedSearch(db, user.id, id);
  if (!search) {
    throw createError({ statusCode: 404, statusMessage: "No such search" });
  }
  const params = { ...search, foundAfter: newSince() };
  const found = await countMatches(db, params, most + 1);
  return { count: Math.min(found, most), more: found > most };
});
