/**
 * The hourly job: link-health checks and Internet Archive lookups, then,
 * while the old document cache is still bound, a step of its retirement.
 */
import type { Db } from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { runLinkChecks } from "./links.ts";
import { retireDocuments } from "./retire-documents.ts";

/**
 * Runs the hourly job and logs what it did.
 * @param deps What it runs against.
 * @param deps.db The database.
 * @param deps.fetch The polite fetch.
 * @param deps.archiveKeys archive.org keys, if set.
 * @param deps.documents The old document cache, until it's unbound.
 * @returns Nothing.
 */
export async function runHourly(deps: {
  db: Db;
  fetch: PluginFetch;
  archiveKeys: string | undefined;
  documents: R2Bucket | undefined;
}): Promise<void> {
  const summary = await runLinkChecks(deps);
  console.log("Link checks finished", summary);
  if (deps.documents) {
    const retired = await retireDocuments(deps.db, deps.documents);
    console.log("Document cache retirement", retired);
  }
}
