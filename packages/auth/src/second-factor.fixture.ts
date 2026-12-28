/** Reading cookies and authenticator secrets, for the second factor tests. */

/** A session cookie, and how a browser would send it. */
export type Cookie = string;

/**
 * The cookies a response sets, leaving out ones it clears.
 * @param response The response.
 * @returns A `cookie` header.
 */
export function cookiesOf(response: Response): Cookie {
  return response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0] ?? "")
    .filter((c) => !c.endsWith("="))
    .join("; ");
}

/**
 * Decodes base32, as authenticator apps read the secret.
 * @param text Base32 text, without padding.
 * @returns The decoded text.
 */
export function fromBase32(text: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...text]
    .map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  return String.fromCodePoint(
    ...(bits.match(/.{8}/gu) ?? []).map((b) => Number.parseInt(b, 2)),
  );
}
