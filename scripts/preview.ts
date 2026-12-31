/**
 * Serves the production build (`pnpm build` first) at port 3000 with `cf dev`.
 *
 *     pnpm --filter @pma/web preview [--var NAME:value …]
 *
 * `cf` looks for local secrets beside its config, in `workers/web`, so this
 * passes on the ones `nuxt dev` uses, from `apps/web/.dev.vars`.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

import { cfWebDir } from "./lib/cf.ts";
import { webDir } from "./lib/wrangler.ts";

const file = join(webDir, ".dev.vars");
const secrets = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
const vars = Object.entries(secrets).flatMap(([name, value]) => [
  "--var",
  `${name}:${value}`,
]);
const server = spawn(
  "pnpm",
  [
    "exec",
    "cf",
    "dev",
    "--",
    "--port",
    "3000",
    "--infer-origin-from-routes=false",
    ...vars,
    // Last, so they win over the file.
    ...process.argv.slice(2),
  ],
  { cwd: cfWebDir, stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.kill(signal));
}
server.on("exit", (code) => process.exit(code ?? 0));
