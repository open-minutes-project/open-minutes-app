/**
 * The key pair that signs browser notifications, which only the ingest Worker
 * holds. Browsers' subscriptions are tied to it: a new pair turns
 * notifications off for everyone until they turn them on again.
 */
import { webcrypto } from "node:crypto";

import { deployConfig, ingestDir, workerExists, wrangler } from "./wrangler.ts";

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

/**
 * Whether the ingest Worker still needs a signing key. Throws rather than
 * guess when Cloudflare can't say, since replacing the key can't be undone.
 * @returns True on the first deploy with notifications.
 */
export function needsPushKey(): boolean {
  if (!workerExists(ingestDir)) return true;
  const list = JSON.parse(
    wrangler(["secret", "list", "--config", deployConfig], {
      capture: true,
      cwd: ingestDir,
    }),
  ) as { name: string }[];
  return !list.some((secret) => secret.name === PUSH_SECRET);
}
