/**
 * Who gets admin email, and the log of sent email that the sending budget is
 * checked against (issues #30 and #32).
 */
import type { Db } from "./index.ts";
import type { EmailKind } from "./schema.ts";
import { newTypeId } from "./typeid.ts";

/**
 * The addresses alerts go to: every admin's.
 * @param db The database.
 * @returns Email addresses.
 */
export async function adminEmails(db: Db): Promise<string[]> {
  const rows = await db
    .selectFrom("auth_user")
    .select("email")
    .where("role", "=", "admin")
    .orderBy("email")
    .execute();
  return rows.map((r) => r.email);
}

/**
 * Logs one attempted email for the sending budget. No addresses are kept.
 * @param db The database.
 * @param entry What was sent.
 * @param entry.kind Why it was sent.
 * @param entry.recipients How many people it went to.
 * @param entry.messageId The provider's ID, when it was accepted.
 * @param entry.error Why it failed, when it did.
 * @param entry.now The time, ISO 8601.
 */
export async function logEmailSend(
  db: Db,
  entry: {
    kind: EmailKind;
    recipients: number;
    messageId?: string | null;
    error?: string | null;
    now: string;
  },
): Promise<void> {
  await db
    .insertInto("email_send")
    .values({
      id: newTypeId("email_send"),
      kind: entry.kind,
      recipients: entry.recipients,
      status: entry.error ? "failed" : "sent",
      message_id: entry.messageId ?? null,
      error: entry.error ?? null,
      sent_at: entry.now,
    })
    .execute();
}
