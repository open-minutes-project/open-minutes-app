import { z } from "zod";

const input = z.object({ email: z.email() });

/**
 * Creates a reader with an email address, as an emailed link did before
 * passkey accounts (ADR 0026). Only on the e2e server; 404 everywhere else.
 * @param event The current request: `email` in the body.
 * @returns Nothing useful.
 */
export default defineEventHandler(async (event) => {
  if (event.context.cloudflare?.env.E2E_OUTBOX !== "1") {
    throw createError({ statusCode: 404 });
  }
  const { email } = input.parse(await readBody(event));
  const now = new Date().toISOString();
  await useDb(event)
    .insertInto("auth_user")
    .values({
      id: crypto.randomUUID(),
      name: "",
      email: email.toLowerCase(),
      email_verified: 1,
      created_at: now,
      updated_at: now,
      role: "reader",
    })
    .onConflict((oc) => oc.column("email").doNothing())
    .execute();
  return { ok: true };
});
