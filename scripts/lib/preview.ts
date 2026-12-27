/** Helpers for a pull request Preview's own config and D1 database. */
import {
  ensureDatabase,
  findDatabaseId,
  missingDatabaseMessage,
  readConfig,
  webDir,
  wrangler,
  writeConfig,
  type D1Binding,
} from "./wrangler.ts";

/**
 * Points every D1 binding in a web config at a Preview's own database, for
 * `wrangler preview` (the `previews` block) and for `wrangler d1` (the top
 * level), so no command given this config can reach production's data.
 * @param config The parsed `wrangler.jsonc`.
 * @param database The Preview's database.
 * @param database.name Its name.
 * @param database.id Its ID.
 * @returns A new config.
 */
export function previewConfig(
  config: Record<string, unknown>,
  database: { name: string; id: string },
): Record<string, unknown> {
  const databases = ((config.d1_databases ?? []) as D1Binding[]).map((db) =>
    Object.assign({}, db, {
      database_name: database.name,
      database_id: database.id,
    }),
  );
  return {
    ...config,
    d1_databases: databases,
    previews: { ...(config.previews as object), d1_databases: databases },
  };
}

/**
 * Writes the web app's `wrangler.deploy.json` for a Preview with its own D1
 * database, created if missing.
 * @param name The Preview's database name.
 */
export function writePreviewConfig(name: string): void {
  const id = ensureDatabase(name);
  if (!id) throw new Error(missingDatabaseMessage(name));
  writeConfig(webDir, previewConfig(readConfig(webDir), { name, id }));
}

/**
 * Deletes a D1 database, if it exists.
 * @param name The database name.
 */
export function deleteDatabase(name: string): void {
  if (findDatabaseId(name)) {
    wrangler(["d1", "delete", name, "--skip-confirmation"]);
  }
}
