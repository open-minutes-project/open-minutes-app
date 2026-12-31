/**
 * Helpers for scripts that run `cf`, the Cloudflare CLI that is replacing
 * Wrangler here (issue #107).
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";

import { ingestDir } from "./wrangler.ts";

/** The folders with a `cloudflare.config.ts`, one for each Worker. */
export const cfDirs = [join(ingestDir, "..", "web"), ingestDir];

/**
 * Builds a Worker with `cf` and checks it as a deploy would. Sends nothing.
 * @param dir One of `cfDirs`.
 */
export function rehearseWithCf(dir: string): void {
  execFileSync("pnpm", ["exec", "cf", "deploy", "--dry-run"], {
    cwd: dir,
    stdio: ["ignore", "inherit", "inherit"],
  });
}
