import type { GenericEndpointContext } from "better-auth";
import { APIError } from "better-auth/api";

import { newPlaceholderEmail } from "./account-names.ts";
import type { AuthConfig } from "./config.ts";
import { readSignUpTicket, useSignUpTicket } from "./sign-up-tickets.ts";

/**
 * Refuses a sign-up that has no ticket to use.
 * @returns The error to throw.
 */
function ticketError(): APIError {
  return new APIError("FORBIDDEN", {
    code: "SIGN_UP_TICKET_NEEDED",
    message: "Start creating the account again",
  });
}

/**
 * Checks a ticket before a passkey prompt, and names the account to be.
 * @param config The database, and whether sign-ups are open.
 * @param ticket The ticket.
 * @returns The new account's name.
 */
export async function nameNewAccount(
  config: AuthConfig,
  ticket: string | null | undefined,
): Promise<string> {
  const found =
    config.signUpsOpen && ticket
      ? await readSignUpTicket(config.db, ticket, new Date())
      : undefined;
  if (!found) throw ticketError();
  return found.name;
}

/**
 * Creates an account without an email address, using up its ticket.
 * @param config The database, and whether sign-ups are open.
 * @param ctx The Better Auth request.
 * @param ticket The ticket.
 * @returns The new reader's ID.
 */
export async function createAccount(
  config: AuthConfig,
  ctx: GenericEndpointContext,
  ticket: string | null | undefined,
): Promise<string> {
  const found =
    config.signUpsOpen && ticket
      ? await useSignUpTicket(config.db, ticket, new Date())
      : undefined;
  if (!found) throw ticketError();
  const user = await ctx.context.internalAdapter.createUser(
    { name: found.name, email: newPlaceholderEmail(), emailVerified: false },
    { method: "passkey" },
  );
  return user.id;
}
