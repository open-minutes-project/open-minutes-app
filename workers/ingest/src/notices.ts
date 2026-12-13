/**
 * Emails subscribers about new meetings and documents (issue #32). Runs after
 * each import; a watermark in `app_meta` remembers how far notices have gone,
 * so each new row is announced once.
 */
import {
  collectNotices,
  confirmedSubscribers,
  getMeta,
  setMeta,
  type Db,
} from "@pma/db";
import { noticeEmail, sendAndLog, subscriptionLinks } from "@pma/email";

import type { Mailer } from "./alerts.ts";

/** The `app_meta` key holding the last notice window's end. */
export const NOTICES_THROUGH = "notices_through";

/**
 * Sends notices for everything created since the last call. The first call
 * only sets the watermark, so existing records are never announced.
 * @param db The database.
 * @param mailer How to send.
 * @param now The time, ISO 8601.
 * @returns How many notices were accepted.
 */
export async function sendNotices(
  db: Db,
  mailer: Mailer,
  now: string,
): Promise<number> {
  const after = await getMeta(db, NOTICES_THROUGH);
  // Move the watermark first: a crash mid-send skips notices rather than
  // sending them twice.
  await setMeta(db, NOTICES_THROUGH, now);
  if (!after) return 0;
  const notices = await collectNotices(db, { after, through: now, now });
  let sent = 0;
  for (const notice of notices) {
    // oxlint-disable-next-line no-await-in-loop -- one body at a time keeps memory flat
    const recipients = await confirmedSubscribers(db, notice.body.id);
    for (const recipient of recipients) {
      const { unsubscribeUrl } = subscriptionLinks(
        mailer.siteUrl,
        recipient.token,
      );
      const email = noticeEmail(notice, {
        siteUrl: mailer.siteUrl,
        unsubscribeUrl,
      });
      // oxlint-disable-next-line no-await-in-loop -- sends one at a time to stay under the provider's rate limit
      const ok = await sendAndLog(
        db,
        mailer.sender,
        "notice",
        { from: mailer.from, to: recipient.email, ...email },
        now,
      );
      if (ok) sent += 1;
    }
  }
  return sent;
}
