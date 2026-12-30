/** Who may start creating an account (ADR 0026). */
import { hashSecret, issueSignUpTicket } from "@pma/auth";
import { takeRateLimit } from "@pma/db";
import type { H3Event } from "h3";

import { localHosts } from "./hosts";

/** Accounts per IP address per hour. */
const SIGN_UPS_PER_ADDRESS = 5;

const HOUR_MS = 60 * 60 * 1000;

/**
 * Whether this is the address passkeys should be made on. A passkey works
 * only on the domain that created it, so one made at the workers.dev address
 * would be no use on the real site.
 * @param event The current request.
 * @returns `true` on the site's own domain, and in development.
 */
export function passkeysBelongHere(event: H3Event): boolean {
  const { hostname } = getRequestURL(event);
  return (
    localHosts.has(hostname) || hostname === new URL(siteOrigin(event)).hostname
  );
}

/**
 * Starts creating an account, after the bot check and the rate limit.
 * @param event The current request.
 * @param turnstileToken The bot check's token, if it's set up.
 * @returns The ticket that Better Auth's sign-up endpoints ask for.
 */
export async function startSignUp(
  event: H3Event,
  turnstileToken: string | undefined,
): Promise<string> {
  if (!accountSignUpsOpen(event) || !passkeysBelongHere(event)) {
    throw createError({
      statusCode: 403,
      statusMessage: "New accounts are closed",
    });
  }
  if (!(await passesTurnstile(event, turnstileToken))) {
    throw createError({ statusCode: 422, statusMessage: "Bot check failed" });
  }
  const db = useDb(event);
  const now = new Date();
  const ip = getRequestHeader(event, "cf-connecting-ip") ?? "unknown";
  const allowed = await takeRateLimit(db, `sign-up:${await hashSecret(ip)}`, {
    windowMs: HOUR_MS,
    max: SIGN_UPS_PER_ADDRESS,
    now,
  });
  if (!allowed) {
    throw createError({
      statusCode: 429,
      statusMessage: "Too many new accounts",
    });
  }
  return await issueSignUpTicket(db, now);
}
