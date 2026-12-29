/**
 * Describes, checks and compares releases (docs/deployment.md).
 *
 *     pnpm release:manifest         # after a build: write release/manifest.json
 *     pnpm release:verify           # is this checkout the release it describes?
 *     pnpm release:compare <file>   # is what's live what this record says?
 *
 * Only `compare` needs Cloudflare access, and it only reads.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  compareRecord,
  effectivePlugins,
  lastMigration,
  liveVersions,
  uploadedPlugins,
  type ReleaseRecord,
} from "./lib/release-record.ts";
import { saveManifest, verifyRelease } from "./lib/release.ts";
import { deployConfig, writeDeployConfig } from "./lib/wrangler.ts";

const root = join(import.meta.dirname, "..");

/**
 * Reads the version each built-in plugin declares.
 * @returns Versions by plugin ID.
 */
async function pluginVersions(): Promise<Record<string, string>> {
  const ids = readdirSync(join(root, "plugins"))
    .filter((name) => name.startsWith("source-") && name !== "source-sdk")
    .map((name) => name.slice("source-".length));
  return Object.fromEntries(
    await Promise.all(
      ids.map(async (id) => {
        const path = join(root, "plugins", `source-${id}`, "src/index.ts");
        const { default: plugin } = (await import(path)) as {
          default: { version: string };
        };
        return [id, plugin.version] as const;
      }),
    ),
  );
}

/**
 * Compares a record with what's live, and fails if they differ.
 * @param file The record.
 * @returns Nothing.
 */
function compare(file: string): void {
  const record = JSON.parse(readFileSync(file, "utf8")) as ReleaseRecord;
  writeDeployConfig(false);
  const differences = compareRecord(record, {
    migration: lastMigration(deployConfig),
    effectivePlugins: effectivePlugins(
      record.pluginVersions,
      uploadedPlugins(deployConfig),
    ),
    workers: Object.fromEntries(
      Object.keys(record.workers).map((name) => [name, liveVersions(name)]),
    ),
  });
  if (differences.length > 0) throw new Error(differences.join("\n"));
  console.log(`What's live matches the release of ${record.app}`);
}

const [command, file] = process.argv.slice(2);
if (command === "manifest") {
  const { app, build } = saveManifest(root, await pluginVersions());
  console.log(`Release ${app}, build ${build}`);
} else if (command === "verify") {
  const { app, build } = verifyRelease(root);
  console.log(`This is release ${app}, build ${build}`);
} else if (command === "compare" && file) {
  compare(file);
} else {
  throw new Error("Usage: release.ts manifest | verify | compare <record>");
}
