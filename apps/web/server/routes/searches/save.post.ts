import { listSearchBodies, saveSearch, toMatchQuery } from "@pma/db";

/**
 * Saves the search someone is looking at. A plain form post, so it works
 * without JavaScript.
 * @param event The current request: form field `search`, the search page's
 *   path and query.
 * @returns A redirect back to the search; to sign-in when signed out; or to
 *   the list, saying why it wasn't saved.
 */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "private, no-store");
  const back = safeNext((await readForm(event)).search);
  const url = new URL(back, siteOrigin(event));
  // Repeated parameters count once, the first time, as on the search page.
  const search = readSearchQuery(
    Object.fromEntries([...url.searchParams].toReversed()),
  );
  if (url.pathname !== "/search" || !toMatchQuery(search.query)) {
    throw createError({ statusCode: 400, statusMessage: "Not a search" });
  }
  // The page may have been open since before they signed out.
  if (!(await getSignIn(event))) {
    const next = encodeURIComponent(back);
    return sendRedirect(event, `/sign-in?next=${next}`, 303);
  }
  const user = await searchesOwner(event);
  const db = useDb(event);
  const { bodyId, jurisdictionId } = search;
  if (bodyId || jurisdictionId) {
    const known = await listSearchBodies(db);
    if (
      (bodyId && !known.some((b) => b.id === bodyId)) ||
      (jurisdictionId &&
        !known.some((b) => b.jurisdictionId === jurisdictionId))
    ) {
      throw createError({ statusCode: 404, statusMessage: "No such place" });
    }
  }
  if (!(await takeSearchChange(event, user.id))) {
    return sendRedirect(event, "/searches?error=limit", 303);
  }
  const saved = await saveSearch(db, user.id, search);
  return sendRedirect(event, saved ? back : "/searches?error=full", 303);
});
