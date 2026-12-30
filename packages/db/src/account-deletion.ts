/** Deleting an account (ADR 0027). */
import { sql, type CompiledQuery } from "kysely";

import { ACCOUNT_DATA } from "./account-data.ts";
import { contactEmail, PLACEHOLDER_EMAIL_SUFFIX } from "./account-email.ts";
import type { Db } from "./index.ts";
import { newTypeId } from "./typeid.ts";

/** What a deleted account is called where its row has to stay. */
export const DELETED_ACCOUNT_NAME = "Deleted account";

/** Stands in for wording that was never published; a reason can't be empty. */
export const REMOVED_WORDING = "(removed)";

/** Which account to delete, and when. */
export interface AccountDeletion {
  userId: string;
  /** The stored address. */
  email: string;
  /** Whether to delete email updates sent to the address too. */
  stopEmails: boolean;
  now: string;
}

/**
 * Withdraws what still waits for review, then removes the wording of all that
 * was never published. An approved report or tracking request publishes
 * nothing, so its wording goes, but the body that was asked for stays: an
 * admin may be setting it up.
 * @param db The database.
 * @param userId The account.
 * @param now The time, ISO 8601.
 * @returns The statements.
 */
function buildClearProposals(
  db: Db,
  userId: string,
  now: string,
): CompiledQuery[] {
  return [
    db
      .updateTable("proposal")
      .set({ status: "withdrawn", reviewed_at: now })
      .where("proposed_by", "=", userId)
      .where("status", "=", "pending")
      .compile(),
    db
      .updateTable("proposal")
      .set({ reason: REMOVED_WORDING })
      .where("proposed_by", "=", userId)
      .where((eb) =>
        eb.or([
          eb("status", "<>", "approved"),
          eb("kind", "in", ["report", "place"]),
        ]),
      )
      .compile(),
    db
      .updateTable("proposal")
      .set({ changes: "{}", base: "{}", evidence_url: null })
      .where("proposed_by", "=", userId)
      .where("status", "<>", "approved")
      .compile(),
  ];
}

/**
 * Deletes what is stored by address rather than by account: unused sign-in
 * links and, when asked, email updates.
 * @param db The database.
 * @param deletion The account.
 * @returns The statements; none for an account without an address.
 */
function buildForgetAddress(
  db: Db,
  deletion: AccountDeletion,
): CompiledQuery[] {
  const email = contactEmail(deletion.email)?.trim().toLowerCase();
  if (!email) return [];
  const links = sql`
    DELETE FROM auth_verification
    WHERE json_valid(value) AND lower(json_extract(value, '$.email')) = ${email}
  `.compile(db);
  if (!deletion.stopEmails) return [links];
  const updates = db
    .deleteFrom("email_subscription")
    .where("email", "=", email)
    .compile();
  return [links, updates];
}

/**
 * Deletes the account's row when nothing refers to it. Otherwise records the
 * deletion and clears the row, which the record then needs.
 * @param db The database.
 * @param userId The account.
 * @param now The time, ISO 8601.
 * @returns The statements.
 */
function buildRemoveRow(db: Db, userId: string, now: string): CompiledQuery[] {
  const unused = ACCOUNT_DATA.filter((d) => d.onDelete !== "delete").map(
    (d) =>
      sql`NOT EXISTS (SELECT 1 FROM ${sql.table(d.table)} WHERE ${sql.ref(d.column)} = ${userId})`,
  );
  return [
    sql`DELETE FROM auth_user WHERE id = ${userId} AND ${sql.join(unused, sql` AND `)}`.compile(
      db,
    ),
    // Says only that it happened: no name, no address.
    sql`
      INSERT INTO audit_event (id, actor_id, actor_role, action, target_id, at)
      SELECT ${newTypeId("audit_event")}, id, role, 'account.delete', id, ${now}
      FROM auth_user WHERE id = ${userId}
    `.compile(db),
    db
      .updateTable("auth_user")
      .set({
        name: DELETED_ACCOUNT_NAME,
        email: `${crypto.randomUUID()}@deleted${PLACEHOLDER_EMAIL_SUFFIX}`,
        email_verified: 0,
        image: null,
        role: "reader",
        suspended_at: null,
        suspended_reason: null,
        contributor_request: null,
        contributor_requested_at: null,
        notify_decisions: 0,
        two_factor_enabled: 0,
        updated_at: now,
        deleted_at: now,
      })
      .where("id", "=", userId)
      .compile(),
  ];
}

/**
 * Builds the statements that delete an account at once. Run them as one
 * batch, so it can't half finish. The caller checks who is asking, and that
 * the account isn't an admin's.
 * @param db The database.
 * @param deletion The account, and whether to stop its email updates.
 * @returns The statements.
 */
export function buildAccountDeletion(
  db: Db,
  deletion: AccountDeletion,
): CompiledQuery[] {
  const { userId, now } = deletion;
  return [
    db
      .insertInto("account_deletion")
      .values({ account_id: userId, deleted_at: now })
      .onConflict((oc) => oc.doNothing())
      .compile(),
    ...ACCOUNT_DATA.filter((d) => d.onDelete === "delete").map((d) =>
      sql`DELETE FROM ${sql.table(d.table)} WHERE ${sql.ref(d.column)} = ${userId}`.compile(
        db,
      ),
    ),
    ...buildForgetAddress(db, deletion),
    ...buildClearProposals(db, userId, now),
    ...buildRemoveRow(db, userId, now),
  ];
}

/**
 * Finds deleted accounts that are back, which only restoring a backup does.
 * @param db The database.
 * @param now The time, ISO 8601.
 * @returns Each one's deletion, to build and run again.
 */
export async function findRestoredAccounts(
  db: Db,
  now: string,
): Promise<AccountDeletion[]> {
  const rows = await db
    .selectFrom("account_deletion as d")
    .innerJoin("auth_user as u", "u.id", "d.account_id")
    .select(["u.id", "u.email"])
    .where("u.deleted_at", "is", null)
    .where("u.role", "<>", "admin")
    .limit(20)
    .execute();
  return rows.map((row) => ({
    userId: row.id,
    email: row.email,
    // The backup can't say what they chose about updates; those have their
    // own way to stop.
    stopEmails: false,
    now,
  }));
}
