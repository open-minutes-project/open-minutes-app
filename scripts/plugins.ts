/**
 * Checks out the plugins repository (the SDK and every source plugin) into
 * `plugins/` at the commit pinned in `plugins.json`. Run it before
 * `pnpm install`; CI does. The checkout is gitignored: it's its own git
 * repository, so plugin changes are committed and pushed from there.
 *
 *     pnpm plugins          # check out the pinned commit
 *     pnpm plugins:update   # pin the plugins repo's latest main, then check out
 *
 * A checkout that has moved off the pin (a branch you're working on) is left
 * alone with a warning, unless `CI` is set.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const pinFile = join(root, "plugins.json");
const dir = join(root, "plugins");

type Pin = { repository: string; branch: string; commit: string };

/**
 * Runs git and returns its trimmed output.
 * @param args Arguments to git.
 * @param cwd Directory to run in.
 * @returns What git printed.
 */
function git(args: string[], cwd = dir): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

/**
 * Reads the commit the checkout is on.
 * @returns The commit, or an empty string before the first checkout.
 */
function currentCommit(): string {
  try {
    return git(["rev-parse", "--verify", "--quiet", "HEAD"]);
  } catch {
    return "";
  }
}

const pin = JSON.parse(readFileSync(pinFile, "utf8")) as Pin;

if (process.argv[2] === "update") {
  const line = git(
    ["ls-remote", pin.repository, `refs/heads/${pin.branch}`],
    root,
  );
  const commit = line.split(/\s/u)[0] ?? "";
  if (!commit) throw new Error(`no ${pin.branch} branch at ${pin.repository}`);
  pin.commit = commit;
  writeFileSync(pinFile, `${JSON.stringify(pin, null, 2)}\n`);
  console.log(`Pinned ${pin.repository} at ${commit}`);
}

if (!existsSync(join(dir, ".git"))) {
  // `git init --object-format` must match the repository's (SHA-256).
  git(["init", "--quiet", "--object-format=sha256", dir], root);
  git(["remote", "add", "origin", pin.repository]);
}
const head = currentCommit();
if (head === pin.commit) {
  console.log(`plugins/ is at the pinned commit ${pin.commit.slice(0, 12)}`);
} else if (head && !process.env.CI) {
  console.warn(
    `plugins/ is at ${head.slice(0, 12)}, not the pinned ${pin.commit.slice(0, 12)}; leaving it. Remove plugins/ and rerun to reset.`,
  );
} else {
  git(["fetch", "--quiet", "--depth=1", "origin", pin.commit]);
  git(["checkout", "--quiet", "--detach", pin.commit]);
  console.log(`Checked out plugins/ at ${pin.commit.slice(0, 12)}`);
}
