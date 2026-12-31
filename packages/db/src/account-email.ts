/**
 * Accounts without an email address (ADR 0026). Better Auth needs a unique
 * address for every account, so these hold a placeholder that can't receive
 * mail. Nothing may show it or send to it.
 */

/** The reserved domain Better Auth's `createPlaceholderEmail` uses. */
export const PLACEHOLDER_EMAIL_SUFFIX = ".placeholder.invalid";

/**
 * Whether an address only stands in for a missing one.
 * @param email The stored or typed address.
 * @returns `true` for a placeholder.
 */
export function isPlaceholderEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(PLACEHOLDER_EMAIL_SUFFIX);
}

/**
 * An account's real address.
 * @param email The stored address, or null for no account.
 * @returns The address; null when there's none to show or send to.
 */
export function contactEmail(email: string | null | undefined): string | null {
  return email && !isPlaceholderEmail(email) ? email : null;
}

/**
 * What to call an account where the address was used before.
 * @param email The stored address, or null for no account.
 * @param name The account's name.
 * @returns The address, or the account's name when it has none.
 */
export function emailOrName(
  email: string | null,
  name: string | null,
): string | null {
  return contactEmail(email) ?? (name || null);
}
