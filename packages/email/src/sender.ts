/**
 * Sending email. Callers use the `EmailSender` interface, so Cloudflare Email
 * Service can be swapped for another provider without touching them
 * (docs/research/email-provider.md).
 */
import { logEmailSend, type Db, type EmailKind } from "@pma/db";

/** A named address. */
export interface Mailbox {
  email: string;
  name: string;
}

/** One email to send. */
export interface OutgoingEmail {
  from: Mailbox;
  to: string | string[];
  replyTo?: string;
  subject: string;
  text: string;
  html?: string;
  /** Extra headers, such as `List-Unsubscribe`. */
  headers?: Record<string, string>;
}

/** Something that delivers email. */
export interface EmailSender {
  send: (email: OutgoingEmail) => Promise<{ messageId: string }>;
}

/**
 * The part of Cloudflare's `SendEmail` binding this uses, declared here so
 * callers don't need Cloudflare's global types.
 */
export interface SendEmailBinding {
  send: (message: {
    from: Mailbox;
    to: string | string[];
    subject: string;
    text: string;
    html?: string;
    replyTo?: string;
    headers?: Record<string, string>;
  }) => Promise<{ messageId: string }>;
}

/**
 * Sends through a Cloudflare Email Service `send_email` binding.
 * @param binding The binding, such as `env.EMAIL`.
 * @returns A sender.
 */
export function cloudflareSender(binding: SendEmailBinding): EmailSender {
  return {
    async send(email) {
      const result = await binding.send({
        from: email.from,
        to: email.to,
        subject: email.subject,
        text: email.text,
        ...(email.html ? { html: email.html } : {}),
        ...(email.replyTo ? { replyTo: email.replyTo } : {}),
        ...(email.headers ? { headers: email.headers } : {}),
      });
      return { messageId: result.messageId };
    },
  };
}

/**
 * Describes a send failure, with Cloudflare's error code when there is one.
 * @param error Anything thrown.
 * @returns A short message.
 */
export function describeSendError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const { code } = error as Error & { code?: unknown };
  return typeof code === "string" ? `${code}: ${error.message}` : error.message;
}

/**
 * Sends one email and logs it for the sending budget. Never throws: a failed
 * send is logged and reported.
 * @param db The database.
 * @param sender How to send.
 * @param kind Why it's sent.
 * @param email The email.
 * @param now The time, ISO 8601.
 * @returns Whether it was accepted.
 */
export async function sendAndLog(
  db: Db,
  sender: EmailSender,
  kind: EmailKind,
  email: OutgoingEmail,
  now: string,
): Promise<boolean> {
  const recipients = Array.isArray(email.to) ? email.to.length : 1;
  try {
    const { messageId } = await sender.send(email);
    await logEmailSend(db, { kind, recipients, messageId, now });
    return true;
  } catch (error) {
    const message = describeSendError(error);
    console.error(`Couldn't send ${kind} email`, message);
    await logEmailSend(db, { kind, recipients, error: message, now });
    return false;
  }
}

/** A sender that keeps what it's given, for tests. */
export interface MemorySender extends EmailSender {
  sent: OutgoingEmail[];
  /** Set to make every send throw this. */
  failure: Error | null;
}

/**
 * Builds an in-memory sender for tests.
 * @returns The sender; read `sent` to see what went out.
 */
export function memorySender(): MemorySender {
  const sender: MemorySender = {
    sent: [],
    failure: null,
    send(email) {
      if (sender.failure) return Promise.reject(sender.failure);
      sender.sent.push(email);
      return Promise.resolve({ messageId: `test-${sender.sent.length}` });
    },
  };
  return sender;
}
