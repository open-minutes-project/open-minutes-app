import {
  bodyInPlace,
  countRecentEmails,
  markConfirmationSent,
  requestSubscription,
} from "@pma/db";
import {
  cloudflareSender,
  confirmationEmail,
  sendAndLog,
  SITE_NAME,
  subscriptionLinks,
} from "@pma/email";
import type { H3Event } from "h3";

/** At most this many confirmation emails a day, against sign-up abuse. */
const CONFIRMATIONS_PER_DAY = 100;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Records a sign-up and sends the confirmation email when one is due. Quietly
 * does nothing for confirmed addresses, repeat sends within the hour, or past the daily cap,
 * so the response never reveals who's subscribed.
 * @param event The current request.
 * @param email The address, as typed.
 * @param bodyId The body to follow.
 * @returns Whether the body exists.
 */
export async function signUp(
  event: H3Event,
  email: string,
  bodyId: string,
): Promise<boolean> {
  const db = useDb(event);
  const now = new Date().toISOString();
  const result = await requestSubscription(db, { email, bodyId, now });
  if (result.action === "none") return result.reason !== "no-body";
  const env = event.context.cloudflare?.env;
  if (!env?.EMAIL || !env.NOTICES_FROM) {
    console.error("Email isn't configured; no confirmation sent");
    return true;
  }
  const since = new Date(Date.now() - DAY_MS).toISOString();
  if (
    (await countRecentEmails(db, "confirmation", since)) >=
    CONFIRMATIONS_PER_DAY
  ) {
    console.warn("Daily confirmation cap reached; no confirmation sent");
    return true;
  }
  const { confirmUrl } = subscriptionLinks(siteOrigin(event), result.token);
  const sent = await sendAndLog(
    db,
    cloudflareSender(env.EMAIL),
    "confirmation",
    {
      from: { email: env.NOTICES_FROM, name: SITE_NAME },
      to: email.trim(),
      ...confirmationEmail(bodyInPlace(result.body), confirmUrl),
    },
    now,
  );
  if (sent) await markConfirmationSent(db, result.token, now);
  return true;
}

/**
 * Reads a field from a posted form.
 * @param form The parsed body.
 * @param name The field.
 * @returns Its value, or an empty string.
 */
export function formField(form: unknown, name: string): string {
  if (typeof form !== "object" || form === null) return "";
  const value = (form as Record<string, unknown>)[name];
  return typeof value === "string" ? value : "";
}
