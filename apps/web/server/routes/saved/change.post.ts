/**
 * Saves or removes a meeting, or removes a moment, for the signed-in person.
 * A plain form post, so it works without JavaScript. What it's about is only
 * in the form, and no redirect says what changed, so request logs don't
 * record it.
 * @param event The current request; see `readSavedChange`. From the list,
 *   `from` is the page of the list.
 * @returns A redirect back to the meeting's page or the list; to sign-in when
 *   signed out; or to the list, saying why nothing was saved.
 */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "private, no-store");
  const change = await readSavedChange(event);
  const { from } = await readForm(event);
  const fromList = from !== undefined;
  const back = fromList ? "/saved" : `/meetings/${change.item.meetingId}`;
  // The page may have been open since before they signed out.
  if (!(await getSignIn(event))) {
    const next = encodeURIComponent(back);
    return sendRedirect(event, `/sign-in?next=${next}`, 303);
  }
  const user = await savedOwner(event);
  const outcome = await changeSaved(event, user.id, change);
  if (outcome === "missing") {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  if (outcome !== "done") {
    return sendRedirect(event, `/saved?error=${outcome}`, 303);
  }
  if (!fromList) return sendRedirect(event, back, 303);
  const page = Number(from) > 1 ? `&page=${Math.trunc(Number(from))}` : "";
  return sendRedirect(event, `/saved?removed=1${page}`, 303);
});
