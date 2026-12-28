/**
 * Turns a source off as soon as a vendor refuses a request sent through the
 * vendor tunnel (ADR 0020), rather than asking again on every run, and tells
 * the admins.
 */
import { adminEmails, type Db } from "@pma/db";
import { sendAndLog } from "@pma/email";

import type { Mailer } from "./alerts.ts";
import type { ImportSummary } from "./run-record.ts";
import { usesTunnel, vendorTunnel } from "./vendor-tunnel.ts";

/** A refusal in a run's errors, as the SDK's `HttpError` words it. */
const REFUSED = /\bGET (https:\/\/\S+) returned (?:401|403)\b/u;

/**
 * Finds a refused request among a run's errors, if it was to a URL that uses
 * the tunnel.
 * @param errors The run's errors.
 * @returns The error's message, or undefined.
 */
export function tunnelRefusal(
  errors: ImportSummary["errors"],
): string | undefined {
  return errors.find(({ message }) => {
    const url = REFUSED.exec(message)?.[1];
    return url !== undefined && URL.canParse(url) && usesTunnel(new URL(url));
  })?.message;
}

/**
 * Turns off a source whose run was refused through the tunnel, and emails the
 * admins. Does nothing while the tunnel is off. A failed email is logged,
 * never thrown.
 * @param db The database.
 * @param mailer How to send; without one, the source is still turned off.
 * @param sourceId The source.
 * @param errors The run's errors.
 * @param now The time, ISO 8601.
 * @returns Whether the source was turned off.
 */
export async function stopRefusedSource(
  db: Db,
  mailer: Mailer | undefined,
  sourceId: string,
  errors: ImportSummary["errors"],
  now: string,
): Promise<boolean> {
  const refusal = vendorTunnel() ? tunnelRefusal(errors) : undefined;
  if (refusal === undefined) return false;
  const source = await db
    .updateTable("source")
    .set((eb) => ({
      enabled: 0,
      edit_version: eb("edit_version", "+", 1),
      updated_at: now,
    }))
    .where("id", "=", sourceId)
    .where("enabled", "=", 1)
    .returning("name")
    .executeTakeFirst();
  if (!source) return false;
  console.warn("Turned off a source its vendor refused", sourceId, refusal);
  if (!mailer) return true;
  try {
    const to = await adminEmails(db);
    if (to.length === 0) return true;
    await sendAndLog(
      db,
      mailer.sender,
      "alert",
      {
        from: mailer.from,
        to,
        subject: `Turned off: ${source.name} was refused`,
        text: [
          `${source.name}'s vendor refused a request sent through the vendor tunnel, so the source is now off and won't ask again.`,
          "",
          refusal,
          "",
          `Source page: ${mailer.siteUrl}/admin/sources/${sourceId}`,
        ].join("\n"),
      },
      now,
    );
  } catch (error) {
    console.error("Emailing about a refused source failed", error);
  }
  return true;
}
