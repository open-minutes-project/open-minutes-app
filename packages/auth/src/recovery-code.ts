/**
 * Recovery codes (ADR 0026): 25 random characters that sign in on their own.
 * Pure, so the format is unit-tested.
 */

/** Crockford's base32: no I, L, O or U, which are easy to misread. */
// cspell:disable-next-line
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 125 bits: far too many to guess, so a fast hash is enough. */
const LENGTH = 25;

const GROUP = 5;

/**
 * Makes a new code.
 * @returns 25 characters in five groups, joined by hyphens.
 */
export function newRecoveryCode(): string {
  // 256 is a multiple of 32, so every character is equally likely.
  const characters = [...crypto.getRandomValues(new Uint8Array(LENGTH))]
    .map((byte) => ALPHABET.charAt(byte % ALPHABET.length))
    .join("");
  const groups = Array.from({ length: LENGTH / GROUP }, (_, i) =>
    characters.slice(i * GROUP, (i + 1) * GROUP),
  );
  return groups.join("-");
}

/**
 * Reads a code as someone typed it: spaces, hyphens and letter case don't
 * matter, and letters the alphabet leaves out count as what they look like.
 * @param typed The text.
 * @returns The 25 characters, or null when it can't be a code.
 */
export function normalizeRecoveryCode(typed: string): string | null {
  const code = typed
    .replaceAll(/[\s\p{Pd}]/gu, "")
    .toUpperCase()
    .replaceAll("O", "0")
    .replaceAll(/[IL]/gu, "1");
  const valid =
    code.length === LENGTH && [...code].every((c) => ALPHABET.includes(c));
  return valid ? code : null;
}

/**
 * SHA-256 of a secret, for storing it.
 * @param text The secret.
 * @returns The digest, hex.
 */
export async function hashSecret(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * The stored form of a code someone typed.
 * @param typed The text.
 * @returns Its hash, or null when it can't be a code.
 */
export async function recoveryCodeHash(typed: string): Promise<string | null> {
  const code = normalizeRecoveryCode(typed);
  return code ? await hashSecret(code) : null;
}
