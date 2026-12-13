/**
 * The latest sign-in token for an address. Only on the e2e server, where
 * `E2E_OUTBOX` keeps links instead of emailing them; 404 everywhere else.
 * @param event The current request: `email` in the query.
 * @returns The token.
 */
export default defineEventHandler((event) => {
  const email = String(getQuery(event).email ?? "");
  const token = e2eSignInToken(event, email);
  if (!token) throw createError({ statusCode: 404 });
  return { token };
});
