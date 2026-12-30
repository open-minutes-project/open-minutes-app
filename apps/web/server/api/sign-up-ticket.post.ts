/**
 * Lets a visitor start creating an account.
 * @param event The current request: `turnstile`, the bot check's token.
 * @returns `{ ticket }`, which works once, for five minutes.
 */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "no-store");
  const { turnstile } = await readForm(event);
  return { ticket: await startSignUp(event, turnstile) };
});
