import { removeSavedSearch } from "@pma/db";

/**
 * Removes one of the signed-in person's saved searches. A plain form post, so
 * it works without JavaScript.
 * @param event The current request: form field `id`.
 * @returns A redirect to the list; to sign-in when signed out.
 */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "private, no-store");
  const { id = "" } = await readForm(event);
  // The page may have been open since before they signed out.
  if (!(await getSignIn(event))) {
    return sendRedirect(event, "/sign-in?next=/searches", 303);
  }
  const user = await searchesOwner(event);
  if (!(await takeSearchChange(event, user.id))) {
    return sendRedirect(event, "/searches?error=limit", 303);
  }
  await removeSavedSearch(useDb(event), user.id, id);
  return sendRedirect(event, "/searches?removed=1", 303);
});
