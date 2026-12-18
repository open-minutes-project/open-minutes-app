/**
 * The hourly job: link-health checks and Internet Archive lookups.
 */
import type { Db } from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { runLinkChecks, type LinkCheckSummary } from "./links.ts";

/** What the hourly job did. */
export interface HourlySummary {
  links: LinkCheckSummary;
}

/**
 * Runs the hourly job and logs what it did.
 * @param deps What it runs against.
 * @param deps.db The database.
 * @param deps.fetch The polite fetch.
 * @param deps.archiveKeys archive.org keys, if set.
 * @param deps.jobRunId The link check's run, if any.
 * @returns What it did.
 */
export async function runHourly(deps: {
  db: Db;
  fetch: PluginFetch;
  archiveKeys: string | undefined;
  jobRunId?: string | undefined;
}): Promise<HourlySummary> {
  const links = await runLinkChecks(deps);
  console.log("Link checks finished", links);
  return { links };
}
