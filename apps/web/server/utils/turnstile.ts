import type { H3Event } from "h3";

/** The form field Turnstile's widget adds to the form it sits in. */
export const TURNSTILE_FIELD = "cf-turnstile-response";

/**
 * The Turnstile site key, when the bot check is set up.
 * @param event The current request.
 * @returns The public site key, or null.
 */
export function turnstileSiteKey(event: H3Event): string | null {
  const env = event.context.cloudflare?.env;
  return env?.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY
    ? env.TURNSTILE_SITE_KEY
    : null;
}

/**
 * Checks a Turnstile token with Cloudflare. Passes when Turnstile isn't set
 * up, so local development and e2e runs need no keys.
 * @param event The current request.
 * @param token The token the widget put in the form.
 * @returns Whether the visitor passed.
 */
export async function passesTurnstile(
  event: H3Event,
  token: string | undefined,
): Promise<boolean> {
  const secret = event.context.cloudflare?.env.TURNSTILE_SECRET_KEY;
  if (!secret || !turnstileSiteKey(event)) return true;
  if (!token) return false;
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  const ip = getRequestHeader(event, "cf-connecting-ip");
  if (ip) body.set("remoteip", ip);
  try {
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body },
    );
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch (error) {
    console.error("Turnstile check failed", error);
    return false;
  }
}
