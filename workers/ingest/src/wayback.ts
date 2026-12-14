/**
 * The Internet Archive's copies of records. The site keeps no copies of its
 * own (Hunter, 2026-12-14), so each record links the publisher's file and
 * the Wayback Machine's snapshot. Links without a snapshot are looked up, and
 * the Wayback Machine is asked to save the live ones it lacks (Save Page Now,
 * https://web.archive.org/save), then looked up again a day later.
 */
import {
  dueArchiveLookups,
  recordArchiveLookup,
  type ArchiveLookup,
  type Db,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

/** Lookups per hourly run. */
const LOOKUPS_PER_RUN = 60;

/** Days before a link without a snapshot is looked up again. */
const RETRY_ARCHIVE_MS = 30 * 86_400_000;

/** How long after a save request the snapshot is looked for. */
const AFTER_SAVE_MS = 86_400_000;

/**
 * Saves per run. Anonymous Save Page Now allows 3 a minute and 200 a day;
 * with archive.org keys, 7 a minute and many more a day.
 */
const SAVES_PER_RUN = { anonymous: 3, keyed: 30 };

/**
 * Hosts the Wayback Machine isn't asked to save: recording players, which it
 * can't capture usefully and the site never keeps (no video, Hunter
 * 2026-12-13).
 */
const NO_SAVE_HOST = /(?:^|\.)(?:youtube\.com|youtu\.be|zoom\.us)$/u;

/** What the job needs. */
export interface WaybackDeps {
  db: Db;
  fetch: PluginFetch;
  /** archive.org S3-style keys, `access:secret`, for higher save limits. */
  archiveKeys?: string | undefined;
}

/** What a run did. */
export interface WaybackSummary {
  /** Snapshots found. */
  archived: number;
  /** Saves asked for. */
  saveRequests: number;
  errors: { url: string; message: string }[];
}

/**
 * Finds the Wayback Machine's snapshot of a URL.
 * @param fetch The polite fetch.
 * @param url The link.
 * @returns The snapshot's URL, or null if there's none.
 */
export async function findArchiveSnapshot(
  fetch: PluginFetch,
  url: string,
): Promise<string | null> {
  const response = await fetch(
    `https://archive.org/wayback/available?url=${encodeURIComponent(url)}`,
  );
  if (!response.ok) throw new Error(`archive.org answered ${response.status}`);
  const body = (await response.json()) as {
    archived_snapshots?: { closest?: { available?: boolean; url?: string } };
  };
  const closest = body.archived_snapshots?.closest;
  if (!closest?.available || !closest.url) return null;
  return closest.url.replace(/^http:/u, "https:");
}

/**
 * Asks the Wayback Machine to save a URL. It captures in the background;
 * the snapshot is looked up later.
 * @param fetch The polite fetch.
 * @param url The link.
 * @param keys archive.org keys, `access:secret`, if any.
 * @returns Nothing; throws if the request is refused.
 */
export async function requestArchiveSave(
  fetch: PluginFetch,
  url: string,
  keys: string | undefined,
): Promise<void> {
  const response = await fetch("https://web.archive.org/save", {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
      ...(keys ? { authorization: `LOW ${keys}` } : {}),
    },
    body: new URLSearchParams({
      url,
      skip_first_archive: "1",
      if_not_archived_within: "30d",
    }).toString(),
  });
  await response.body?.cancel();
  if (!response.ok) {
    throw new Error(`Save Page Now answered ${response.status}`);
  }
}

/**
 * Whether to ask for a save: the link works, isn't a recording, and hasn't
 * been asked for already (a save that found nothing isn't repeated).
 * @param link The lookup.
 * @returns True to ask.
 */
function shouldSave(link: ArchiveLookup): boolean {
  if (link.status === "broken" || link.requestedAt !== null) return false;
  return !NO_SAVE_HOST.test(new URL(link.url).hostname);
}

/**
 * Asks for a save, turning a refusal into its reason.
 * @param deps What the job runs against.
 * @param url The link.
 * @returns Null when the request was accepted, else why it wasn't.
 */
async function trySave(deps: WaybackDeps, url: string): Promise<string | null> {
  try {
    await requestArchiveSave(deps.fetch, url, deps.archiveKeys);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Looks up due links' snapshots, asking for saves of the ones without.
 * @param deps What the job runs against.
 * @param now The current time.
 * @returns What it did.
 */
export async function runArchiveLookups(
  deps: WaybackDeps,
  now: Date,
): Promise<WaybackSummary> {
  const summary: WaybackSummary = { archived: 0, saveRequests: 0, errors: [] };
  const saves = deps.archiveKeys
    ? SAVES_PER_RUN.keyed
    : SAVES_PER_RUN.anonymous;
  const at = now.getTime();
  const due = await dueArchiveLookups(
    deps.db,
    {
      lookedUpBefore: new Date(at - RETRY_ARCHIVE_MS).toISOString(),
      savedLookupBefore: new Date(at - AFTER_SAVE_MS).toISOString(),
    },
    LOOKUPS_PER_RUN,
  );
  for (const link of due) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- one request at a time is polite
      const archiveUrl = await findArchiveSnapshot(deps.fetch, link.url);
      const wanted = !archiveUrl && shouldSave(link);
      // Out of saves: leave the rest due for the next run.
      if (wanted && summary.saveRequests >= saves) break;
      // oxlint-disable-next-line no-await-in-loop -- as above
      const saveError = wanted ? await trySave(deps, link.url) : null;
      const requested = wanted && saveError === null;
      if (requested) summary.saveRequests += 1;
      // oxlint-disable-next-line no-await-in-loop -- records follow requests
      await recordArchiveLookup(
        deps.db,
        link.url,
        { archiveUrl, requested, saveError },
        now.toISOString(),
      );
      if (archiveUrl) summary.archived += 1;
      if (saveError !== null) {
        // Refused (such as rate-limited): stop here, the rest stay due.
        summary.errors.push({ url: link.url, message: saveError });
        break;
      }
    } catch (error) {
      summary.errors.push({
        url: link.url,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return summary;
}
