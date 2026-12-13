/**
 * Signs out and goes home. A plain form post.
 * @param event The current request.
 * @returns A redirect home, clearing the session cookie.
 */
export default defineEventHandler(async (event) => {
  const result = await useAuth(event).api.signOut({
    headers: event.headers,
    returnHeaders: true,
  });
  for (const cookie of result.headers.getSetCookie()) {
    appendResponseHeader(event, "set-cookie", cookie);
  }
  return sendRedirect(event, "/", 303);
});
