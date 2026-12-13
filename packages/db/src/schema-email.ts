/**
 * Kysely table types for email (issues #30 and #32). Part of `schema.ts`,
 * split for length.
 */

export type EmailKind = "alert" | "confirmation" | "notice";

/** One email the app tried to send, for the sending budget. No addresses. */
export interface EmailSendTable {
  id: string;
  kind: EmailKind;
  recipients: number;
  status: "sent" | "failed";
  message_id: string | null;
  error: string | null;
  sent_at: string;
}
