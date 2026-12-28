/**
 * Email subscriptions per body: sign-up with double opt-in, and
 * unsubscribing, which deletes the row. Addresses are never returned to
 * public pages; only the body a token belongs to is.
 */
import type { Db } from "./index.ts";
import { newTypeId, parseTypeId } from "./typeid.ts";

/** Wait this long before sending another confirmation to the same address. */
export const CONFIRMATION_RESEND_MS = 60 * 60 * 1000;

/** Unconfirmed sign-ups older than this are deleted. */
export const UNCONFIRMED_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Normalizes an address for storage and matching.
 * @param email What was typed.
 * @returns The address, trimmed and lowercased.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Mints a link secret: 32 random bytes, base64url.
 * @returns The token.
 */
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCodePoint(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");
}

/** What to do after a sign-up request. */
export type SignUpResult =
  | {
      action: "send";
      token: string;
      body: { id: string; name: string; place: string };
    }
  | { action: "none"; reason: "confirmed" | "recently-sent" | "no-body" };

/**
 * Records a sign-up and decides whether to send a confirmation. Already
 * confirmed addresses and repeat sends within the hour get no email, and the caller shows
 * the same page either way, so the form doesn't reveal who's subscribed.
 * @param db The database.
 * @param request The address, body and time.
 * @param request.email The address, as typed.
 * @param request.bodyId The body to follow.
 * @param request.now The time, ISO 8601.
 * @returns Whether to send, with the link token.
 */
export async function requestSubscription(
  db: Db,
  request: { email: string; bodyId: string; now: string },
): Promise<SignUpResult> {
  const email = normalizeEmail(request.email);
  const body = parseTypeId(request.bodyId, "body")
    ? await db
        .selectFrom("body as b")
        .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
        .select(["b.id", "b.name", "j.name as place"])
        .where("b.id", "=", request.bodyId)
        .executeTakeFirst()
    : undefined;
  if (!body) return { action: "none", reason: "no-body" };
  const existing = await db
    .selectFrom("email_subscription")
    .select(["token", "confirmed_at", "confirmation_sent_at"])
    .where("email", "=", email)
    .where("body_id", "=", body.id)
    .executeTakeFirst();
  if (existing?.confirmed_at) return { action: "none", reason: "confirmed" };
  const lastSent = Date.parse(existing?.confirmation_sent_at ?? "");
  if (Date.parse(request.now) - lastSent < CONFIRMATION_RESEND_MS) {
    return { action: "none", reason: "recently-sent" };
  }
  if (existing) return { action: "send", token: existing.token, body };
  const token = newToken();
  await db
    .insertInto("email_subscription")
    .values({
      id: newTypeId("email_subscription"),
      email,
      body_id: body.id,
      token,
      created_at: request.now,
    })
    .execute();
  return { action: "send", token, body };
}

/**
 * Records that a confirmation email went out.
 * @param db The database.
 * @param token The subscription's token.
 * @param now The time, ISO 8601.
 */
export async function markConfirmationSent(
  db: Db,
  token: string,
  now: string,
): Promise<void> {
  await db
    .updateTable("email_subscription")
    .set({ confirmation_sent_at: now })
    .where("token", "=", token)
    .execute();
}

/** The body a link's subscription follows. */
export interface SubscriptionBody {
  id: string;
  name: string;
  /** The name of the place it belongs to. */
  place: string;
  confirmed: boolean;
}

/**
 * Looks up which body a token's subscription follows.
 * @param db The database.
 * @param token The link's token.
 * @returns The body, or undefined for an unknown token.
 */
export async function findSubscription(
  db: Db,
  token: string,
): Promise<SubscriptionBody | undefined> {
  if (!token) return undefined;
  const row = await db
    .selectFrom("email_subscription as s")
    .innerJoin("body as b", "b.id", "s.body_id")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select(["b.id", "b.name", "j.name as place", "s.confirmed_at"])
    .where("s.token", "=", token)
    .executeTakeFirst();
  return row
    ? {
        id: row.id,
        name: row.name,
        place: row.place,
        confirmed: row.confirmed_at !== null,
      }
    : undefined;
}

/**
 * Confirms a subscription from its link.
 * @param db The database.
 * @param token The link's token.
 * @param now The time, ISO 8601.
 * @returns The body, or undefined for an unknown token.
 */
export async function confirmSubscription(
  db: Db,
  token: string,
  now: string,
): Promise<SubscriptionBody | undefined> {
  const found = await findSubscription(db, token);
  if (!found) return undefined;
  if (!found.confirmed) {
    await db
      .updateTable("email_subscription")
      .set({ confirmed_at: now })
      .where("token", "=", token)
      .execute();
  }
  return { ...found, confirmed: true };
}

/**
 * Unsubscribes by deleting the row, address and all.
 * @param db The database.
 * @param token The link's token.
 * @returns The body it followed, or undefined for an unknown token.
 */
export async function unsubscribe(
  db: Db,
  token: string,
): Promise<SubscriptionBody | undefined> {
  const found = await findSubscription(db, token);
  if (!found) return undefined;
  await db
    .deleteFrom("email_subscription")
    .where("token", "=", token)
    .execute();
  return found;
}

/**
 * Deletes sign-ups that were never confirmed.
 * @param db The database.
 * @param now The time, ISO 8601.
 */
export async function purgeUnconfirmed(db: Db, now: string): Promise<void> {
  const cutoff = new Date(Date.parse(now) - UNCONFIRMED_TTL_MS).toISOString();
  await db
    .deleteFrom("email_subscription")
    .where("confirmed_at", "is", null)
    .where("created_at", "<", cutoff)
    .execute();
}

/** Someone to email about a body. */
export interface Recipient {
  email: string;
  token: string;
}

/**
 * The confirmed subscribers of a body.
 * @param db The database.
 * @param bodyId The body.
 * @returns Addresses with their unsubscribe tokens.
 */
export async function confirmedSubscribers(
  db: Db,
  bodyId: string,
): Promise<Recipient[]> {
  return await db
    .selectFrom("email_subscription")
    .select(["email", "token"])
    .where("body_id", "=", bodyId)
    .where("confirmed_at", "is not", null)
    .orderBy("id")
    .execute();
}
