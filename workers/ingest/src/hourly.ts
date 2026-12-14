/**
 * The hourly job: link-health checks and Internet Archive lookups, then,
 * while the old document cache is still bound, a step of its retirement.
 */
import type { Db } from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { runLinkChecks, type LinkCheckSummary } from "./links.ts";
import { retireDocuments, type RetireSummary } from "./retire-documents.ts";

/** What the hourly job did. */
export interface HourlySummary {
  links: LinkCheckSummary;
  retired: RetireSummary | null;
}

/**
 * Runs the hourly job and logs what it did.
 * @param deps What it runs against.
 * @param deps.db The database.
 * @param deps.fetch The polite fetch.
 * @param deps.archiveKeys archive.org keys, if set.
 * @param deps.documents The old document cache, until it's unbound.
 * @returns What it did.
 */
export async function runHourly(deps: {
  db: Db;
  fetch: PluginFetch;
  archiveKeys: string | undefined;
  documents: R2Bucket | undefined;
}): Promise<HourlySummary> {
  const links = await runLinkChecks(deps);
  console.log("Link checks finished", links);
  let retired: RetireSummary | null = null;
  if (deps.documents) {
    retired = await retireDocuments(deps.db, deps.documents);
    console.log("Document cache retirement", retired);
  }
  return { links, retired };
}
