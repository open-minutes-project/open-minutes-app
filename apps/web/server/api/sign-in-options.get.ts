/**
 * What the sign-in pages offer: whether anyone may create an account, and
 * the Turnstile site key if the bot check is set up.
 * @param event The current request.
 * @returns `{ signUpsOpen, siteKey }`; the key is null when there's no widget.
 */
export default defineEventHandler((event) => ({
  signUpsOpen: accountSignUpsOpen(event) && passkeysBelongHere(event),
  siteKey: turnstileSiteKey(event),
}));
