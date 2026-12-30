/**
 * Signs out and goes home. A plain form post.
 * @param event The current request.
 * @returns A redirect home, clearing the session cookie.
 */
export default defineEventHandler(async (event) => {
  await clearSignIn(event);
  return sendRedirect(event, "/", 303);
});
