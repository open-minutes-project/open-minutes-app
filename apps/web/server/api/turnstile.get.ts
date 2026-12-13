/**
 * The Turnstile site key for the sign-in form, if the bot check is set up.
 * @param event The current request.
 * @returns `{ siteKey }`, null when there's no widget.
 */
export default defineEventHandler((event) => ({
  siteKey: turnstileSiteKey(event),
}));
