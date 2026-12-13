/**
 * Link-health checks (#31). A scheduled job re-checks published URLs through
 * the polite fetch, records what it found, and looks up an Internet Archive
 * snapshot for links that broke. Nothing here is specific to artifacts except
 * which URLs get queued, so other links (such as press coverage) can join.
 */
import {
  dueArchiveLookups,
  dueLinks,
  queueArtifactLinks,
  queuePressLinks,
  recordArchiveLookup,
  recordLinkCheck,
  type Db,
  type LinkCheckResult,
} from "@pma/db";
import { RobotsDisallowedError, type PluginFetch } from "@pma/source-sdk";

import {
  parseZoomShareLink,
  ZoomRecordingGoneError,
  zoomPlayPath,
  type ZoomShareLink,
} from "./zoom.ts";

/** Links checked per run. At one request a second per host, a few minutes. */
export const LINKS_PER_RUN = 60;

/** A link is checked again after this long. */
export const RECHECK_LINK_MS = 7 * 86_400_000;

/** A broken link with no snapshot is looked up again after this long. */
export const RETRY_ARCHIVE_MS = 30 * 86_400_000;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
]);

/**
 * Describes an error for the check's detail.
 * @param error Anything thrown.
 * @returns Its message.
 */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Classifies an HTTP status.
 * @param status The status.
 * @returns Whether it means the item is gone, answering, or neither.
 */
function classify(status: number): "ok" | "gone" | "unknown" {
  if (status >= 200 && status < 400) return "ok";
  if (status === 429 || status >= 500) return "unknown";
  return "gone";
}

/**
 * Checks a YouTube video through oEmbed, which answers 4xx for a removed or
 * private video; watch pages answer 200 either way.
 * @param fetch The polite fetch.
 * @param url The video's URL.
 * @returns What the check found.
 */
async function checkYouTube(
  fetch: PluginFetch,
  url: string,
): Promise<LinkCheckResult> {
  const oembed = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;
  const response = await fetch(oembed);
  await response.body?.cancel();
  const kind = classify(response.status);
  if (kind === "ok") {
    return { outcome: "ok", httpStatus: response.status, finalUrl: null };
  }
  const detail =
    kind === "gone"
      ? "YouTube says the video is removed or private"
      : `YouTube answered HTTP ${response.status}`;
  return { outcome: kind, httpStatus: response.status, detail };
}

/**
 * Checks a Zoom recording through the share page's own API: the page answers
 * 200 even after Zoom deletes the recording.
 * @param fetch The polite fetch.
 * @param link The share link.
 * @returns What the check found.
 */
async function checkZoom(
  fetch: PluginFetch,
  link: ZoomShareLink,
): Promise<LinkCheckResult> {
  try {
    await zoomPlayPath(fetch, link);
    return { outcome: "ok", httpStatus: 200, finalUrl: null };
  } catch (error) {
    if (error instanceof ZoomRecordingGoneError) {
      return {
        outcome: "gone",
        httpStatus: 200,
        detail: `Zoom: ${error.message}`,
      };
    }
    throw error;
  }
}

/**
 * Requests a URL with HEAD, falling back to GET for servers that refuse HEAD.
 * @param fetch The polite fetch.
 * @param url The link.
 * @returns The response, body discarded.
 */
async function request(fetch: PluginFetch, url: string): Promise<Response> {
  const head = await fetch(url, { method: "HEAD" });
  if (head.ok) return head;
  await head.body?.cancel();
  const get = await fetch(url);
  await get.body?.cancel();
  return get;
}

/**
 * Checks one link.
 * @param fetch The polite fetch.
 * @param url The link.
 * @returns What the check found.
 */
export async function checkLink(
  fetch: PluginFetch,
  url: string,
): Promise<LinkCheckResult> {
  try {
    if (YOUTUBE_HOSTS.has(new URL(url).hostname)) {
      return await checkYouTube(fetch, url);
    }
    const zoom = parseZoomShareLink(url);
    if (zoom) return await checkZoom(fetch, zoom);
    const response = await request(fetch, url);
    const kind = classify(response.status);
    if (kind === "ok") {
      const moved = response.url !== "" && response.url !== url;
      return {
        outcome: "ok",
        httpStatus: response.status,
        finalUrl: moved ? response.url : null,
      };
    }
    return {
      outcome: kind,
      httpStatus: response.status,
      detail: `HTTP ${response.status}`,
    };
  } catch (error) {
    const detail =
      error instanceof RobotsDisallowedError
        ? "The site's robots.txt doesn't allow checking it"
        : message(error);
    return { outcome: "unknown", httpStatus: null, detail };
  }
}

/**
 * Asks the Internet Archive for the snapshot closest to now.
 * @param fetch The polite fetch.
 * @param url The broken link.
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

/** How a link-check run went. */
export interface LinkCheckSummary {
  checked: number;
  broken: number;
  archived: number;
  errors: { url: string; message: string }[];
}

/**
 * Looks up snapshots for broken links that don't have one yet.
 * @param deps What the job runs against.
 * @param deps.db The database.
 * @param deps.fetch The polite fetch.
 * @param now The current time.
 * @param summary Where to count results.
 */
async function lookUpArchives(
  deps: { db: Db; fetch: PluginFetch },
  now: Date,
  summary: LinkCheckSummary,
): Promise<void> {
  const before = new Date(now.getTime() - RETRY_ARCHIVE_MS).toISOString();
  for (const url of await dueArchiveLookups(deps.db, before, LINKS_PER_RUN)) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- one request at a time is polite
      const snapshot = await findArchiveSnapshot(deps.fetch, url);
      // oxlint-disable-next-line no-await-in-loop -- records follow requests
      await recordArchiveLookup(deps.db, url, snapshot, now.toISOString());
      if (snapshot) summary.archived += 1;
    } catch (error) {
      summary.errors.push({ url, message: message(error) });
    }
  }
}

/**
 * Checks the links that are due, then looks up snapshots for broken ones.
 * @param deps What the job runs against.
 * @param deps.db The database.
 * @param deps.fetch The polite fetch.
 * @param deps.now The clock; defaults to the real time.
 * @returns How it went.
 */
export async function runLinkChecks(deps: {
  db: Db;
  fetch: PluginFetch;
  now?: () => Date;
}): Promise<LinkCheckSummary> {
  const now = deps.now ?? (() => new Date());
  const summary: LinkCheckSummary = {
    checked: 0,
    broken: 0,
    archived: 0,
    errors: [],
  };
  await queueArtifactLinks(deps.db);
  await queuePressLinks(deps.db);
  const before = new Date(now().getTime() - RECHECK_LINK_MS).toISOString();
  for (const url of await dueLinks(deps.db, before, LINKS_PER_RUN)) {
    // oxlint-disable-next-line no-await-in-loop -- one request at a time is polite
    const result = await checkLink(deps.fetch, url);
    // oxlint-disable-next-line no-await-in-loop -- records follow requests
    const status = await recordLinkCheck(
      deps.db,
      url,
      result,
      now().toISOString(),
    );
    summary.checked += 1;
    if (status === "broken") summary.broken += 1;
  }
  await lookUpArchives(deps, now(), summary);
  return summary;
}
