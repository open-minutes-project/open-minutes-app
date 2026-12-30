/**
 * Sign-up tickets (ADR 0026). The site hands one out after its bot check and
 * rate limit, and creating an account uses it up. Better Auth's own passkey
 * endpoints can do neither check, so they refuse without a ticket.
 */
import type { Db } from "@pma/db";

import { randomAccountName } from "./account-names.ts";
import { hashSecret } from "./recovery-code.ts";

/** How long a ticket works. */
export const TICKET_MS = 5 * 60 * 1000;

/** What a ticket will create. */
export interface SignUpTicket {
  /** The new account's name, fixed now so the passkey prompt can show it. */
  name: string;
}

/**
 * The key a ticket is stored under, which doesn't reveal the ticket.
 * @param ticket The ticket.
 * @returns The identifier.
 */
async function identifierOf(ticket: string): Promise<string> {
  return `sign-up:${await hashSecret(ticket)}`;
}

/**
 * Hands out a ticket. Only call this once the visitor has passed the bot
 * check and the rate limit.
 * @param db The database.
 * @param now The time.
 * @returns The ticket.
 */
export async function issueSignUpTicket(db: Db, now: Date): Promise<string> {
  const ticket = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const at = now.toISOString();
  await db
    .insertInto("auth_verification")
    .values({
      id: crypto.randomUUID(),
      identifier: await identifierOf(ticket),
      value: JSON.stringify({ name: randomAccountName() }),
      expires_at: new Date(now.getTime() + TICKET_MS).toISOString(),
      created_at: at,
      updated_at: at,
    })
    .execute();
  return ticket;
}

/**
 * Reads a ticket without using it, so someone who closes the passkey prompt
 * can try again.
 * @param db The database.
 * @param ticket The ticket.
 * @param now The time.
 * @returns What it creates; undefined when it's used, expired or made up.
 */
export async function readSignUpTicket(
  db: Db,
  ticket: string,
  now: Date,
): Promise<SignUpTicket | undefined> {
  const row = await db
    .selectFrom("auth_verification")
    .select("value")
    .where("identifier", "=", await identifierOf(ticket))
    .where("expires_at", ">", now.toISOString())
    .executeTakeFirst();
  return row && (JSON.parse(row.value) as SignUpTicket);
}

/**
 * Uses up a ticket. Of two requests with the same one, only one succeeds.
 * @param db The database.
 * @param ticket The ticket.
 * @param now The time.
 * @returns What it creates; undefined when it's used, expired or made up.
 */
export async function useSignUpTicket(
  db: Db,
  ticket: string,
  now: Date,
): Promise<SignUpTicket | undefined> {
  const row = await db
    .deleteFrom("auth_verification")
    .where("identifier", "=", await identifierOf(ticket))
    .where("expires_at", ">", now.toISOString())
    .returning("value")
    .executeTakeFirst();
  return row && (JSON.parse(row.value) as SignUpTicket);
}
