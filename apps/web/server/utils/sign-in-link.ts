/** Emailed sign-in links, within limits that keep alerts going out. */
import { APIError, SIGN_IN_LINK_SECONDS } from "@pma/auth";
import { emailVolume, normalizeEmail, takeRateLimit } from "@pma/db";
import {
  cloudflareSender,
  sendAndLog,
  signInEmail,
  signInLinkUrl,
  SITE_NAME,
} from "@pma/email";
import type { H3Event } from "h3";

/** Emails a month included with Workers Paid; then $0.35 per 1,000. */
export const EMAILS_PER_MONTH = 3000;

/** Sign-in links stop at this share of the month's emails, so alerts go out. */
const SIGN_IN_BUDGET_SHARE = 0.8;

/** Sign-in links per address per hour. Better Auth limits each IP too. */
const SIGN_IN_LINKS_PER_ADDRESS = 3;

const HOUR_MS = 60 * 60 * 1000;

/**
 * Links kept instead of sent when the `E2E_OUTBOX` variable is set, which
 * only the e2e server does. Keyed by address.
 */
const outbox: Map<string, string> = ((
  globalThis as Record<string, unknown>
).signInOutbox ??= new Map<string, string>()) as Map<string, string>;

/**
 * The latest sign-in link for an address, in e2e runs only.
 * @param event The current request.
 * @param email The address.
 * @returns The link's path, or undefined outside e2e runs.
 */
export function e2eSignInLink(
  event: H3Event,
  email: string,
): string | undefined {
  if (event.context.cloudflare?.env.E2E_OUTBOX !== "1") return undefined;
  return outbox.get(normalizeEmail(email));
}

/**
 * SHA-256 of a string, hex, so rate limit keys hold no addresses.
 * @param text The text.
 * @returns The digest.
 */
async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Refuses sign-in links once this month's email nears the included amount,
 * so alerts to subscribers still go out.
 * @param event The current request.
 * @param now The time.
 * @returns Nothing; throws an `APIError` past the share.
 */
async function checkSignInBudget(event: H3Event, now: Date): Promise<void> {
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  ).toISOString();
  const { total } = await emailVolume(useDb(event), monthStart);
  if (total >= EMAILS_PER_MONTH * SIGN_IN_BUDGET_SHARE) {
    console.warn("Email budget nearly used; sign-in link refused");
    throw new APIError("SERVICE_UNAVAILABLE", {
      message: "Sign-in is paused for now",
    });
  }
}

/**
 * Emails a sign-in link, within the per-address limit and the email budget.
 * @param event The current request.
 * @param email The address.
 * @param token The link's token.
 * @param next The page to open after signing in.
 * @returns Nothing; throws an `APIError` to refuse.
 */
export async function sendSignInLink(
  event: H3Event,
  email: string,
  token: string,
  next: string,
): Promise<void> {
  const db = useDb(event);
  const env = event.context.cloudflare?.env;
  const now = new Date();
  const address = normalizeEmail(email);
  const allowed = await takeRateLimit(db, `sign-in:${await sha256(address)}`, {
    windowMs: HOUR_MS,
    max: SIGN_IN_LINKS_PER_ADDRESS,
    now,
  });
  if (!allowed) {
    throw new APIError("TOO_MANY_REQUESTS", {
      message: "Too many sign-in links for this address",
    });
  }
  if (env?.E2E_OUTBOX === "1") {
    outbox.set(address, signInLinkUrl("", token, next));
    return;
  }
  await checkSignInBudget(event, now);
  if (!env?.EMAIL || !env.NOTICES_FROM) {
    throw new APIError("SERVICE_UNAVAILABLE", {
      message: "Email isn't configured",
    });
  }
  const sent = await sendAndLog(
    db,
    cloudflareSender(env.EMAIL),
    "sign-in",
    {
      from: { email: env.NOTICES_FROM, name: SITE_NAME },
      to: address,
      ...signInEmail(
        signInLinkUrl(siteOrigin(event), token, next),
        SIGN_IN_LINK_SECONDS / 60,
      ),
    },
    now.toISOString(),
  );
  if (!sent) {
    throw new APIError("SERVICE_UNAVAILABLE", {
      message: "The email couldn't be sent",
    });
  }
}
