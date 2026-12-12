import { hashPassword } from "better-auth/crypto";

/** Who to make an admin. */
export interface AdminAccount {
  email: string;
  name: string;
  password: string;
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
 * Builds SQL that creates an admin with an email and password, or, if the
 * email already has an account, makes it an admin, replaces its password, and
 * signs it out everywhere. This is the only way accounts are created: public
 * sign-up is off. The SQL is run with `wrangler d1 execute`, so it works on
 * the local and the production database alike.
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
    `DELETE FROM auth_session WHERE user_id = ${userId}`,
    `DELETE FROM auth_account WHERE provider_id = 'credential' AND user_id = ${userId}`,
    // Better Auth uses the user ID as a credential account's account_id.
    `INSERT INTO auth_account (id, account_id, provider_id, user_id, password, created_at, updated_at)
SELECT ${literal(crypto.randomUUID())}, id, 'credential', id, ${literal(hash)}, ${at}, ${at}
FROM auth_user WHERE email = ${literal(email)}`,
  ]
    .map((statement) => `${statement};\n`)
    .join("");
}
