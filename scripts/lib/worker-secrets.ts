/**
 * The secrets a deploy makes for the two Workers when they have none yet. They
 * are uploaded with the deploy and never printed or stored anywhere else.
 */
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { needsPushKey, newPushKey, PUSH_SECRET } from "./push-key.ts";
import { ensureTurnstile } from "./turnstile.ts";
import { deployConfig, webHostnames, wrangler } from "./wrangler.ts";

const AUTH_SECRET = "BETTER_AUTH_SECRET";
const TURNSTILE_SECRET = "TURNSTILE_SECRET_KEY";

/**
 * Lists the names of the deployed web Worker's secrets.
 * @returns Secret names; empty before the first deploy.
 */
function secretNames(): string[] {
  try {
    const list = JSON.parse(
      wrangler(["secret", "list", "--config", deployConfig], {
        capture: true,
      }),
    ) as { name: string }[];
    return list.map((secret) => secret.name);
  } catch {
    // The Worker doesn't exist yet.
    return [];
  }
}

/**
 * Makes the secrets the web app is missing.
 * @returns Them by name; empty when it has them all.
 */
export async function missingWebSecrets(): Promise<Record<string, string>> {
  const existing = secretNames();
  const secrets: Record<string, string> = {};
  if (!existing.includes(AUTH_SECRET)) {
    console.log(`Generating ${AUTH_SECRET} for the first deploy…`);
    secrets[AUTH_SECRET] = randomBytes(32).toString("base64");
  }
  if (!existing.includes(TURNSTILE_SECRET)) {
    const keys = await ensureTurnstile(webHostnames());
    if (keys) {
      secrets.TURNSTILE_SITE_KEY = keys.siteKey;
      secrets[TURNSTILE_SECRET] = keys.secretKey;
    }
  }
  return secrets;
}

/**
 * Makes the key for signing notifications if the ingest Worker has none.
 * @returns It by name; empty when there is one.
 */
export async function missingIngestSecrets(): Promise<Record<string, string>> {
  if (!needsPushKey()) return {};
  console.log(`Generating ${PUSH_SECRET}…`);
  return { [PUSH_SECRET]: await newPushKey() };
}

/**
 * Deploys with new secrets, passed in a file that only lasts as long.
 * @param secrets The new secrets; those already on the Worker are kept.
 * @param deploy Runs the deploy with the extra arguments it's given.
 */
export function withSecrets(
  secrets: Record<string, string>,
  deploy: (extraArgs: string[]) => void,
): void {
  if (Object.keys(secrets).length === 0) {
    deploy([]);
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), "deploy-secrets-"));
  try {
    const file = join(dir, "secrets.json");
    writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
    deploy(["--secrets-file", file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
