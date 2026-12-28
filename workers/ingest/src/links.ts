/**
 * Link-health checks. A scheduled job re-checks published URLs through
 * the polite fetch, records what it found, then looks up Internet Archive
 * snapshots (`wayback.ts`). Nothing here is specific to artifacts except
 * which URLs get queued, so other links (such as press coverage) can join.
 */
import {
  dueLinks,
  LINK_RECHECK_MS,
  queueArtifactLinks,
  queuePressLinks,
  recordLinkCheck,
  trackJobStep,
  type LinkCheckResult,
} from "@pma/db";
import {
  RobotsDisallowedError,
  systemClock,
  type PluginFetch,
} from "@pma/source-sdk";

import { runArchiveLookups, type WaybackDeps } from "./wayback.ts";
import {
  parseZoomShareLink,
  ZoomRecordingGoneError,
  zoomPlayPath,
  type ZoomShareLink,
} from "./zoom.ts";

/** Links checked per run. At one request a second per host, a few minutes. */
const LINKS_PER_RUN = 60;

/**
 * How long after it starts a run stops taking on work, waits included.
 * Cloudflare ends a scheduled run at 15 minutes, losing its results, and one
 * request with its retries can take a few.
 */
const RUN_BUDGET_MS = 12 * 60_000;

/** The part of that link checks may use, leaving time for the lookups. */
const CHECKS_BUDGET_MS = 6 * 60_000;

/** A link is checked again after this long. */
export const RECHECK_LINK_MS = LINK_RECHECK_MS;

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
 * Pages PrimeGov redirects to, answering 200, when it has no such document:
 * the first for GET, the second for HEAD (seen 2026-12-28).
 */
const NOT_FOUND_PAGE = /\/(?:PublishedDocumentError|Errors\/NotFound)$/iu;

/**
 * Where a response was redirected to. A fragment never reaches the server,
 * so losing one isn't a redirect.
 * @param response The response.
 * @param url The link requested.
 * @returns The final URL, or null if it wasn't redirected.
 */
function redirectedTo(response: Response, url: string): string | null {
  if (response.url === "") return null;
  const requested = new URL(url);
  requested.hash = "";
  return response.url === requested.href ? null : response.url;
}

/**
 * Requests a URL with HEAD, then with GET if HEAD fails or is redirected.
 * PrimeGov redirects HEAD to a "not found" page for documents GET serves.
 * @param fetch The polite fetch.
 * @param url The link.
 * @returns The response, body discarded, and where the link has moved to.
 *   When HEAD and GET are redirected to different places, neither is a
 *   lasting address (PrimeGov signs one per request), so it hasn't moved.
 */
async function request(
  fetch: PluginFetch,
  url: string,
): Promise<{ response: Response; finalUrl: string | null }> {
  const head = await fetch(url, { method: "HEAD" });
  const headTo = redirectedTo(head, url);
  if (head.ok && headTo === null) return { response: head, finalUrl: null };
  await head.body?.cancel();
  const get = await fetch(url);
  await get.body?.cancel();
  const getTo = redirectedTo(get, url);
  const lasting = !head.ok || headTo === getTo;
  return { response: get, finalUrl: lasting ? getTo : null };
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
    const { response, finalUrl } = await request(fetch, url);
    const kind = classify(response.status);
    if (kind === "ok") {
      if (response.url && NOT_FOUND_PAGE.test(new URL(response.url).pathname)) {
        return {
          outcome: "gone",
          httpStatus: response.status,
          detail: "Redirects to a “not found” page",
        };
      }
      return { outcome: "ok", httpStatus: response.status, finalUrl };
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

/** How a link-check run went. */
export interface LinkCheckSummary {
  checked: number;
  broken: number;
  archived: number;
  saveRequests: number;
  errors: { url: string; message: string }[];
}

/**
 * Checks the links that are due, then looks up the Internet Archive's
 * snapshots, asking it to save records it has none of. Links it has no time
 * for stay due.
 * @param deps What the job runs against.
 * @param deps.db The database.
 * @param deps.fetch The polite fetch.
 * @param deps.archiveKeys archive.org keys, for higher save limits.
 * @param deps.now The clock; defaults to the real time.
 * @param deps.jobRunId The link check's run; the Archive lookups become a
 *   run under it.
 * @returns How it went.
 */
export async function runLinkChecks(
  deps: WaybackDeps & { now?: () => Date; jobRunId?: string | undefined },
): Promise<LinkCheckSummary> {
  const now = deps.now ?? (() => new Date());
  const clock = deps.clock ?? systemClock;
  const startedAt = clock.now();
  const deadline = startedAt + RUN_BUDGET_MS;
  const summary: LinkCheckSummary = {
    checked: 0,
    broken: 0,
    archived: 0,
    saveRequests: 0,
    errors: [],
  };
  await queueArtifactLinks(deps.db);
  await queuePressLinks(deps.db);
  const before = new Date(now().getTime() - LINK_RECHECK_MS).toISOString();
  for (const url of await dueLinks(deps.db, before, LINKS_PER_RUN)) {
    if (clock.now() >= startedAt + CHECKS_BUDGET_MS) break;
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
  const wayback = await trackJobStep(
    deps.db,
    deps.jobRunId ? { kind: "wayback", parentId: deps.jobRunId } : null,
    now,
    async () => await runArchiveLookups({ ...deps, clock, deadline }, now()),
    (done) => ({
      status: done.errors.length > 0 ? "partial" : "succeeded",
      summary: { archived: done.archived, saveRequests: done.saveRequests },
      error:
        done.errors.length > 0 ? `${done.errors.length} lookups failed` : null,
    }),
  );
  summary.archived = wayback.archived;
  summary.saveRequests = wayback.saveRequests;
  summary.errors.push(...wayback.errors);
  return summary;
}
