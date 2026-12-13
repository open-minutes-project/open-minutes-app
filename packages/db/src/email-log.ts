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

/** Emails sent in a period, for the budget. */
export interface EmailVolume {
  /** Accepted emails by kind; each recipient counts once. */
  sent: Record<EmailKind, number>;
  total: number;
  failed: number;
}

/**
 * Counts emails sent since a time, as Cloudflare bills them: per recipient.
 * @param db The database.
 * @param since The period's start, ISO 8601.
 * @returns Counts by kind, the total, and failed sends.
 */
export async function emailVolume(db: Db, since: string): Promise<EmailVolume> {
  const rows = await db
    .selectFrom("email_send")
    .select(["kind", "status"])
    .select((eb) => eb.fn.sum<number>("recipients").as("recipients"))
    .where("sent_at", ">=", since)
    .groupBy(["kind", "status"])
    .execute();
  const volume: EmailVolume = {
    sent: { alert: 0, confirmation: 0, notice: 0, "sign-in": 0, decision: 0 },
    total: 0,
    failed: 0,
  };
  for (const row of rows) {
    const count = Number(row.recipients);
    if (row.status === "failed") {
      volume.failed += count;
    } else {
      volume.sent[row.kind] += count;
      volume.total += count;
    }
  }
  return volume;
}

/**
 * Counts emails of one kind sent since a time, for rate limits.
 * @param db The database.
 * @param kind Which kind.
 * @param since ISO 8601.
 * @returns How many sends were attempted.
 */
export async function countRecentEmails(
  db: Db,
  kind: EmailKind,
  since: string,
): Promise<number> {
  const row = await db
    .selectFrom("email_send")
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .where("kind", "=", kind)
    .where("sent_at", ">=", since)
    .executeTakeFirstOrThrow();
  return Number(row.n);
}

/**
 * Counts subscriptions, without addresses.
 * @param db The database.
 * @returns Confirmed and still-unconfirmed subscriptions.
 */
export async function subscriptionCounts(
  db: Db,
): Promise<{ confirmed: number; pending: number }> {
  const row = await db
    .selectFrom("email_subscription")
    .select((eb) => [
      eb.fn.count<number>("confirmed_at").as("confirmed"),
      eb.fn.countAll<number>().as("all"),
    ])
    .executeTakeFirstOrThrow();
  const confirmed = Number(row.confirmed);
  return { confirmed, pending: Number(row.all) - confirmed };
}
