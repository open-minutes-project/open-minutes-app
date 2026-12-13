/**
 * Creates an empty D1 migration named for the current UTC time, so parallel
 * branches never pick the same file name:
 *
 *     pnpm db:migration add_widgets
 *     → packages/db/migrations/20261213044500_add_widgets.sql
 *
 * Wrangler orders migrations by their leading number, so these sort after
 * the original `0001`–`0017` files and by creation time among themselves. It
 * tracks applied migrations by file name, so nothing already applied runs
 * again.
 */
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const name = process.argv[2] ?? "";
if (!/^[a-z][a-z0-9_]*$/u.test(name)) {
  console.error("Usage: pnpm db:migration <snake_case_name>");
  process.exit(1);
}
const stamp = new Date().toISOString().replaceAll(/[-:T]/gu, "").slice(0, 14);
const file = join(
  import.meta.dirname,
  "..",
  "packages",
  "db",
  "migrations",
  `${stamp}_${name}.sql`,
);
if (existsSync(file)) {
  console.error(`${file} already exists`);
  process.exit(1);
}
writeFileSync(file, `-- ${name.replaceAll("_", " ")}\n`);
console.log(file);
