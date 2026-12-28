/**
 * The latest sign-in link for an address. Only on the e2e server, where
 * `E2E_OUTBOX` keeps links instead of emailing them; 404 everywhere else.
 * @param event The current request: `email` in the query.
 * @returns The link's path on this site.
 */
export default defineEventHandler((event) => {
  const email = String(getQuery(event).email ?? "");
  const path = e2eSignInLink(event, email);
  if (!path) throw createError({ statusCode: 404 });
  return { path };
});
