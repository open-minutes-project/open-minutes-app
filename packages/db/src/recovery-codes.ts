/** Recovery codes for signing in (ADR 0026). Only hashes are stored. */
import type { Db } from "./index.ts";

/** An account's recovery code, without anything secret. */
export interface RecoveryCodeState {
  createdAt: string;
  /** Null until the person has shown they saved it. */
  confirmedAt: string | null;
}

/**
 * Stores a new code for an account. Any older code stops working.
 * @param db The database.
 * @param userId The account.
 * @param codeHash The new code's hash.
 * @param now The time, ISO 8601.
 * @returns Nothing.
 */
export async function replaceRecoveryCode(
  db: Db,
  userId: string,
  codeHash: string,
  now: string,
): Promise<void> {
  const code = { code_hash: codeHash, created_at: now, confirmed_at: null };
  await db
    .insertInto("auth_recovery_code")
    .values({ user_id: userId, ...code, first_confirmed_at: null })
    .onConflict((oc) => oc.column("user_id").doUpdateSet(code))
    .execute();
}

/**
 * Finds whose code this is.
 * @param db The database.
 * @param codeHash The hash of the code someone entered.
 * @returns The account's ID, if the code is in use.
 */
export async function findRecoveryCodeOwner(
  db: Db,
  codeHash: string,
): Promise<string | undefined> {
  const row = await db
    .selectFrom("auth_recovery_code")
    .select("user_id")
    .where("code_hash", "=", codeHash)
    .executeTakeFirst();
  return row?.user_id;
}

/**
 * Records that someone has saved their code, which entering it shows.
 * @param db The database.
 * @param userId The account.
 * @param codeHash The hash of the code they entered.
 * @param now The time, ISO 8601.
 * @returns Whether that is the account's current code.
 */
export async function confirmRecoveryCode(
  db: Db,
  userId: string,
  codeHash: string,
  now: string,
): Promise<boolean> {
  const row = await db
    .updateTable("auth_recovery_code")
    .set((eb) => ({
      confirmed_at: eb.fn.coalesce("confirmed_at", eb.val(now)),
      first_confirmed_at: eb.fn.coalesce("first_confirmed_at", eb.val(now)),
    }))
    .where("user_id", "=", userId)
    .where("code_hash", "=", codeHash)
    .returning("user_id")
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * When an account's code was made and saved.
 * @param db The database.
 * @param userId The account.
 * @returns The code's dates; null when there's no code.
 */
export async function recoveryCodeState(
  db: Db,
  userId: string,
): Promise<RecoveryCodeState | null> {
  const row = await db
    .selectFrom("auth_recovery_code")
    .select(["created_at", "confirmed_at"])
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return row
    ? { createdAt: row.created_at, confirmedAt: row.confirmed_at }
    : null;
}
