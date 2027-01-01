/**
 * The key pair that signs browser notifications, which only the ingest Worker
 * holds. Browsers' subscriptions are tied to it: a new pair turns
 * notifications off for everyone until they turn them on again.
 */
import { webcrypto } from "node:crypto";

/** The ingest Worker's secret. */
export const PUSH_SECRET = "PUSH_SIGNING_KEY";

/**
 * Makes a signing key.
 * @returns A private JWK for ES256, as JSON.
 */
export async function newPushKey(): Promise<string> {
  const { privateKey } = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const { kty, crv, x, y, d } = await webcrypto.subtle.exportKey(
    "jwk",
    privateKey,
  );
  return JSON.stringify({ kty, crv, x, y, d });
}
