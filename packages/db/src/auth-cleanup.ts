/**
 * Deletes what signing in leaves behind (ADR 0026): rate-limit counts, which
 * can hold an IP address, expired sessions and links, and accounts someone
 * started to create but never finished.
 */
import { PLACEHOLDER_EMAIL_SUFFIX } from "./account-email.ts";
import type { Db } from "./index.ts";

const HOUR_MS = 60 * 60 * 1000;

/** The longest window any sign-in limit counts over. */
const SIGN_IN_WINDOW_MS = HOUR_MS;

/** How long an unfinished account waits, and the longest other limit. */
const DAY_MS = 24 * HOUR_MS;

/**
 * Deletes accounts without an address that were never given a way back in:
 * no passkey, and no recovery code ever saved. Nobody can have used one.
 * @param db The database.
 * @param cutoff Only accounts created before this, ISO 8601.
 * @returns Nothing.
 */
async function deleteUnfinishedAccounts(db: Db, cutoff: string): Promise<void> {
  await db
    .deleteFrom("auth_user")
    .where("role", "=", "reader")
    // A deleted account's row looks the same, but other rows refer to it.
    .where("deleted_at", "is", null)
    .where("email", "like", `%${PLACEHOLDER_EMAIL_SUFFIX}`)
    .where("created_at", "<", cutoff)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("auth_passkey")
            .select("auth_passkey.id")
            .whereRef("auth_passkey.user_id", "=", "auth_user.id"),
        ),
      ),
    )
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("auth_recovery_code as code")
            .select("code.user_id")
            .whereRef("code.user_id", "=", "auth_user.id")
            .where("code.first_confirmed_at", "is not", null),
        ),
      ),
    )
    .execute();
}

/**
 * Deletes expired sign-in data. Safe to run as often as you like.
 * @param db The database.
 * @param now The time.
 * @returns Nothing.
 */
export async function purgeSignInLeftovers(db: Db, now: Date): Promise<void> {
  const at = now.toISOString();
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  await db
    .deleteFrom("auth_rate_limit")
    .where("last_request", "<", now.getTime() - SIGN_IN_WINDOW_MS)
    .execute();
  await db
    .deleteFrom("rate_counter")
    .where((eb) =>
      eb.or([
        eb("window_start", "<", ago(DAY_MS)),
        eb.and([
          eb("key", "like", "sign-%"),
          eb("window_start", "<", ago(SIGN_IN_WINDOW_MS)),
        ]),
      ]),
    )
    .execute();
  await db.deleteFrom("auth_session").where("expires_at", "<", at).execute();
  await db
    .deleteFrom("auth_verification")
    .where("expires_at", "<", at)
    .execute();
  await deleteUnfinishedAccounts(db, ago(DAY_MS));
}
