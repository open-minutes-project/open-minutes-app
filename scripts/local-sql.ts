/**
 * Runs SQL files on the local database, in order:
 *
 *     pnpm db:local e2e/fixtures/bodies.sql
 */
import { runLocalSql } from "./lib/cf.ts";

const files = process.argv.slice(2);
if (files.length === 0) throw new Error("Usage: pnpm db:local <file.sql>...");
for (const file of files) {
  runLocalSql(file);
  console.log(`Ran ${file}`);
}
