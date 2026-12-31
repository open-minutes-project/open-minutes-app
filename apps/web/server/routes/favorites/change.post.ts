import { addFavorite, getBody, removeFavorite } from "@pma/db";

/**
 * Adds a body to the signed-in person's favorites, or removes it. A plain
 * form post, so it works without JavaScript. The body is named only in the
 * form, and no redirect says what changed, so request logs don't record it.
 * @param event The current request: form fields `body`, `favorite` ("1" or
 *   "0") and, from the list, `from`.
 * @returns A redirect back to the body's page or the list; to sign-in when
 *   signed out; or to the list, saying why nothing was added.
 */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "private, no-store");
  const form = await readForm(event);
  const db = useDb(event);
  const body = await getBody(db, form.body ?? "");
  if (!body) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  const back = form.from === "list" ? "/favorites" : bodyPath(body);
  // The page may have been open since before they signed out.
  if (!(await getSignIn(event))) {
    const next = encodeURIComponent(back);
    return sendRedirect(event, `/sign-in?next=${next}`, 303);
  }
  const user = await favoritesOwner(event);
  if (!(await takeFavoriteChange(event, user.id))) {
    return sendRedirect(event, "/favorites?error=limit", 303);
  }
  if (form.favorite !== "1") {
    await removeFavorite(db, user.id, body.id);
    const removed = form.from === "list" ? "?removed=1" : "";
    return sendRedirect(event, back + removed, 303);
  }
  const added = await addFavorite(db, user.id, body.id);
  return sendRedirect(event, added ? back : "/favorites?error=full", 303);
});
