/**
 * Kysely table types for email (issues #30 and #32). Part of `schema.ts`,
 * split for length.
 */

export type EmailKind =
  | "alert"
  | "confirmation"
  | "notice"
  | "sign-in"
  | "decision";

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

/** One address following one body. Deleted on unsubscribe. */
export interface EmailSubscriptionTable {
  id: string;
  /** Lowercased and trimmed. */
  email: string;
  body_id: string;
  /** Secret in confirm and unsubscribe links. */
  token: string;
  created_at: string;
  confirmed_at: string | null;
  confirmation_sent_at: string | null;
}
