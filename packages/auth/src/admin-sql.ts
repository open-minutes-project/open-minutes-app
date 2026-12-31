import { newTypeId } from "@pma/db";
import { hashPassword } from "better-auth/crypto";

/** Who to make an admin. */
export interface AdminAccount {
  email: string;
  name: string;
  password: string;
  /**
   * Also remove the second factor, for an owner who has lost both their
   * authenticator app and their backup codes (ADR 0024).
   */
  resetSecondFactor?: boolean;
}

/** Shortest password `adminSql` accepts. */
export const MIN_PASSWORD_LENGTH = 12;

/**
 * Quotes a value as an SQLite string literal.
 * @param value Any text.
 * @returns The value in single quotes, with quotes inside doubled.
 */
function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * Builds SQL that ends a reader's own ways in, for one who becomes an admin:
 * an admin's passkeys only come after a second factor, and recovery codes
 * never open an admin's account (ADR 0026).
 * @param email The account's address.
 * @returns SQL statements.
 */
function endReaderAccess(email: string): string[] {
  const user = `SELECT id FROM auth_user WHERE email = ${literal(email)}`;
  return [
    `DELETE FROM auth_passkey WHERE user_id IN
  (${user} AND coalesce(two_factor_enabled, 0) = 0)`,
    `DELETE FROM auth_recovery_code WHERE user_id IN (${user})`,
  ];
}

/**
 * Builds SQL that creates an admin with an email and password, or, if the
 * email already has an account, makes it an admin, replaces its password, and
 * signs it out everywhere, connected apps included. This is the only way
 * admins are made, and the offline way back in.
 * It's recorded in the audit trail. The SQL is run with `cf d1 raw` or
 * `wrangler d1 execute`, so it works on the local and the production database
 * alike.
 * @param account Email, display name, and password.
 * @param now The time to record, for tests.
 * @returns SQL statements, separated by `;`.
 */
export async function adminSql(
  account: AdminAccount,
  now = new Date(),
): Promise<string> {
  const email = account.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/u.test(email)) {
    throw new Error(`Not an email address: ${account.email}`);
  }
  if (account.password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    );
  }
  const hash = await hashPassword(account.password);
  const at = literal(now.toISOString());
  const userId = `(SELECT id FROM auth_user WHERE email = ${literal(email)})`;
  return [
    `INSERT INTO auth_user (id, name, email, email_verified, created_at, updated_at, role)
VALUES (${literal(crypto.randomUUID())}, ${literal(account.name)}, ${literal(email)}, 1, ${at}, ${at}, 'admin')
ON CONFLICT (email) DO UPDATE SET role = 'admin', updated_at = excluded.updated_at`,
    ...["auth_session", "auth_device_code", "push_device"].map(
      (table) => `DELETE FROM ${table} WHERE user_id = ${userId}`,
    ),
    // Connected apps, and changes they were waiting to make.
    `DELETE FROM auth_oauth_refresh_token WHERE user_id = ${userId}`,
    `DELETE FROM auth_oauth_consent WHERE user_id = ${userId}`,
    `UPDATE mcp_plan SET status = 'cancelled', finished_at = ${at}
WHERE status IN ('pending', 'approved') AND (user_id = ${userId} OR decided_by = ${userId})`,
    ...endReaderAccess(email),
    ...(account.resetSecondFactor
      ? [
          `DELETE FROM auth_passkey WHERE user_id = ${userId}`,
          `DELETE FROM auth_two_factor WHERE user_id = ${userId}`,
          `UPDATE auth_user SET two_factor_enabled = 0 WHERE id = ${userId}`,
        ]
      : []),
    `DELETE FROM auth_account WHERE provider_id = 'credential' AND user_id = ${userId}`,
    // Better Auth uses the user ID as a credential account's account_id.
    `INSERT INTO auth_account (id, account_id, provider_id, user_id, password, created_at, updated_at)
SELECT ${literal(crypto.randomUUID())}, id, 'credential', id, ${literal(hash)}, ${at}, ${at}
FROM auth_user WHERE email = ${literal(email)}`,
    `INSERT INTO audit_event (id, actor_id, actor_role, action, target_id, after, note, at)
SELECT ${literal(newTypeId("audit_event", now.getTime()))}, id, 'admin', 'security.reset', id,
  ${literal(JSON.stringify({ outcome: "succeeded", secondFactorReset: account.resetSecondFactor === true }))},
  'From the command line', ${at}
FROM auth_user WHERE email = ${literal(email)}`,
  ]
    .map((statement) => `${statement};\n`)
    .join("");
}
