/**
 * Creates the admin account, or resets its password. Public sign-up is off,
 * so this is how the owner gets in.
 *
 *   pnpm admin:create --email you@example.org --name "Your Name"           # local D1
 *   pnpm admin:create --email you@example.org --name "Your Name" --remote  # production
 *
 * Asks for the password (or reads ADMIN_PASSWORD), hashes it with Better
 * Auth, and runs the SQL from `adminSql` with `cf` locally or Wrangler in
 * production. Running it again for the same email sets a new password, signs out every session
 * and disconnects its apps, then lists the transcription workers, whose own
 * tokens keep working until revoked. `--reset-second-factor` also removes the
 * second factor, for when the app and the backup codes are both lost.
 * `--remote` must reach the account CI deploys to: export
 * CLOUDFLARE_ACCOUNT_ID (the repo variable's value), then either
 * `wrangler login` or export CLOUDFLARE_API_TOKEN.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { adminSql } from "../packages/auth/src/admin-sql.ts";
import { queryLocal, runLocalSql } from "./lib/cf.ts";
import { deployConfig, wrangler, writeDeployConfig } from "./lib/wrangler.ts";

/**
 * Reads a line from the terminal without echoing it.
 * @param prompt Shown before the input.
 * @returns What was typed, without the newline.
 */
function readHidden(prompt: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) {
    throw new Error("No terminal to ask for a password: set ADMIN_PASSWORD");
  }
  stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve, reject) => {
    let value = "";
    const onData = (chunk: string): void => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u0003") {
          stdin.setRawMode(false);
          reject(new Error("Cancelled"));
          return;
        }
        value = char === "\u007F" ? value.slice(0, -1) : value + char;
      }
    };
    stdin.on("data", onData);
  });
}

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
    remote: { type: "boolean", default: false },
    "reset-second-factor": { type: "boolean", default: false },
  },
});

if (!values.email) {
  throw new Error(
    'Usage: pnpm admin:create --email <email> [--name "<name>"] [--reset-second-factor] [--remote]',
  );
}

// Find the production database before asking for a password, so a wrong
// account fails fast.
if (values.remote) {
  writeDeployConfig(false);
}

let password = process.env.ADMIN_PASSWORD;
if (!password) {
  password = await readHidden("Password: ");
  if ((await readHidden("Again: ")) !== password) {
    throw new Error("Passwords don't match");
  }
}

const sql = await adminSql({
  email: values.email,
  name: values.name ?? values.email,
  password,
  resetSecondFactor: values["reset-second-factor"],
});

const remote = ["d1", "execute", "DB", "--remote", "--config", deployConfig];
const workers =
  "SELECT name, created_at, last_seen_at FROM transcription_worker WHERE revoked_at IS NULL";
const dir = mkdtempSync(join(tmpdir(), "create-admin-"));
try {
  const file = join(dir, "admin.sql");
  writeFileSync(file, sql, { mode: 0o600 });
  if (values.remote) {
    wrangler([...remote, "--file", file, "--yes"]);
  } else {
    runLocalSql(file);
  }
  console.log(
    `${values.email} is an admin. Its sessions and connected apps are signed out.`,
  );
  console.log(
    "Transcription workers that still have access. Revoke any you don't recognize at /admin/transcription:",
  );
  if (values.remote) wrangler([...remote, "--command", workers]);
  else console.log(queryLocal(workers));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
