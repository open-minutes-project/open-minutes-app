import { hashSecret } from "@pma/auth";
import { confirmRecoveryCode, replaceRecoveryCode } from "@pma/db";
import { z } from "zod";

const input = z.object({ email: z.email() });

/**
 * Creates a reader with an email address, as accounts had before passkeys
 * (ADR 0026), and gives them a new recovery code. Only on the e2e server; 404
 * everywhere else.
 * @param event The current request: `email` in the body.
 * @returns `{ code }`, which signs in.
 */
export default defineEventHandler(async (event) => {
  if (event.context.cloudflare?.env.E2E_OUTBOX !== "1") {
    throw createError({ statusCode: 404 });
  }
  const email = input.parse(await readBody(event)).email.toLowerCase();
  const db = useDb(event);
  const now = new Date().toISOString();
  await db
    .insertInto("auth_user")
    .values({
      id: crypto.randomUUID(),
      name: "",
      email,
      email_verified: 1,
      created_at: now,
      updated_at: now,
      role: "reader",
    })
    .onConflict((oc) => oc.column("email").doNothing())
    .execute();
  const { id } = await db
    .selectFrom("auth_user")
    .select("id")
    .where("email", "=", email)
    .executeTakeFirstOrThrow();
  // Any 25 digits make a valid code.
  const digits = [...crypto.getRandomValues(new Uint8Array(25))];
  const code = digits.map((byte) => byte % 10).join("");
  const hash = await hashSecret(code);
  await replaceRecoveryCode(db, id, hash, now);
  await confirmRecoveryCode(db, id, hash, now);
  return { code };
});
