/**
 * Emails the owner when a source starts failing, keeps returning nothing, or
 * recovers. Alerting never fails an import.
 */
import {
  adminEmails,
  evaluateSourceAlert,
  markAlertNotified,
  type Db,
} from "@pma/db";
import {
  alertEmail,
  cloudflareSender,
  sendAndLog,
  SITE_NAME,
  type EmailSender,
  type Mailbox,
} from "@pma/email";

/** How the ingest Worker sends email. */
export interface Mailer {
  sender: EmailSender;
  from: Mailbox;
  /** The site's origin, for links to the admin pages. */
  siteUrl: string;
}

/**
 * Builds a mailer from the Worker's email binding.
 * @param env The bindings with an optional email sender and site URL.
 * @param from The address to send from.
 * @returns The mailer, or undefined without an email binding.
 */
export function mailerFor(
  env: { EMAIL?: SendEmail; SITE_URL: string },
  from: string,
): Mailer | undefined {
  if (!env.EMAIL) return undefined;
  return {
    sender: cloudflareSender(env.EMAIL),
    from: { email: from, name: SITE_NAME },
    siteUrl: env.SITE_URL,
  };
}

/**
 * Checks the source's alert after a run, and emails the admins about any
 * change.
 * @param db The database.
 * @param mailer How to send; without one, alerts are still recorded.
 * @param runId The run that just finished.
 * @param now The time, ISO 8601.
 */
export async function alertAfterRun(
  db: Db,
  mailer: Mailer | undefined,
  runId: string,
  now: string,
): Promise<void> {
  try {
    const change = await evaluateSourceAlert(db, runId, now);
    if (!change || !mailer) return;
    const to = await adminEmails(db);
    if (to.length === 0) {
      console.warn("No admin to email about source alert", change.alertId);
      return;
    }
    const sent = await sendAndLog(
      db,
      mailer.sender,
      "alert",
      { from: mailer.from, to, ...alertEmail(change, mailer.siteUrl) },
      now,
    );
    if (sent && change.change !== "resolved") {
      await markAlertNotified(db, change.alertId, now);
    }
  } catch (error) {
    console.error("Source alert check failed", error);
  }
}
