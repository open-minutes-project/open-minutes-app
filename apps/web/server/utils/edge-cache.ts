/**
 * The edge cache: rendered pages and public JSON kept in Cloudflare's cache
 * (the Cache API, one copy per data center) for anonymous visitors, served
 * stale while a fresh copy renders in the background. Nuxt's own `swr` route
 * rules can't do this on Workers: they cache in one isolate's memory, keyed by
 * URL alone, which would hand every visitor the first visitor's locale, theme
 * and header.
 *
 * Pages vary by the locale picked from Accept-Language and by the theme
 * cookie, so those are part of a page's key. Anyone with any other cookie (a
 * signed-in session) skips the cache, as do forms, admin pages and anything
 * that sets a cookie. `server/middleware/1.edge-cache.ts` wires it in.
 *
 * Pure apart from the cache it's given, so it is unit-tested.
 */
import { pickLocale } from "../../shared/utils/locale.ts";
import { placeCookie } from "../../shared/utils/nearby.ts";
import { parseTheme, themeCookie } from "../../shared/utils/theme.ts";

/** Seconds a cached copy is served without a background refresh. */
export const freshForSeconds = 120;

/**
 * Seconds a cached copy is kept: past {@link freshForSeconds} it is still
 * served at once, while a fresh copy renders for the next visitor.
 */
export const keepForSeconds = 60 * 60 * 24;

/** Response header naming how the cache answered: HIT, STALE or MISS. */
export const statusHeader = "x-edge-cache";

/** When the cached copy was rendered, in ms since the epoch. */
const storedAtHeader = "x-edge-stored-at";

/** The rendered response's own Cache-Control, restored when served. */
const originCacheControlHeader = "x-edge-origin-cache-control";

/**
 * Cookies that don't make a visitor's pages their own. The theme is part of a
 * page's key; the place is read only by `/api/nearby`, which is never cached.
 */
const sharedCookies = new Set([themeCookie, placeCookie]);

/** Top-level sections of public pages: `/{section}/{id}[/{slug or view}]`. */
const pageSections = new Set(["jurisdictions", "bodies", "meetings"]);

/** Single public pages. */
const pagePaths = new Set([
  "/",
  "/search",
  "/find",
  "/privacy",
  "/api-docs",
  "/design-system",
]);

/** Files for crawlers. */
const dataPaths = new Set(["/robots.txt", "/sitemap.xml"]);

/** Public read APIs the pages fetch; none reads the visitor. */
const dataApis = new Set([
  "site",
  "nav",
  "jurisdictions",
  "bodies",
  "meetings",
  "press",
  "search",
  "directory",
]);

/** How a request is cached, or `null` when it isn't. */
export interface EdgeCachePlan {
  /** The cache key: the request URL plus what the page varies by. */
  key: string;
}

/** The subset of the Cache API this module uses. */
export interface EdgeCacheStore {
  delete(key: string): Promise<boolean>;
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
}

/**
 * Whether a path is a public page or public data (and which), or neither.
 * @param path The URL's path.
 * @returns `page`, `data` or `null`.
 */
export function edgeCacheKind(path: string): "page" | "data" | null {
  if (pagePaths.has(path)) return "page";
  if (dataPaths.has(path) || /^\/sitemaps\/[\w-]+\.xml$/u.test(path)) {
    return "data";
  }
  const segments = path.split("/").slice(1);
  if (segments.some((s) => s === "" || s === "suggest")) return null;
  const [first, second] = segments;
  if (
    first === "v1" &&
    second &&
    ["jurisdictions", "bodies", "meetings", "search"].includes(second) &&
    segments.length <= 4
  )
    return "data";
  if (first === "api") {
    return second && dataApis.has(second) && segments.length <= 4
      ? "data"
      : null;
  }
  if (first && second && pageSections.has(first) && segments.length <= 3) {
    // Feeds and Markdown records read nothing from the visitor.
    return /\.(?:ics|xml|md)$/u.test(path) ? "data" : "page";
  }
  return null;
}

/**
 * Cookie names in a Cookie header.
 * @param header The request's Cookie header.
 * @returns The names, with their values.
 */
function cookies(header: string | null): Map<string, string> {
  const found = new Map<string, string>();
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=");
    const name = (at === -1 ? part : part.slice(0, at)).trim();
    if (name) found.set(name, at === -1 ? "" : part.slice(at + 1).trim());
  }
  return found;
}

/**
 * Decides whether a request may be answered from the edge cache, and its key.
 * @param request The incoming request's method, URL and headers.
 * @param buildId Nuxt build owning the assets and API shapes.
 * @returns The plan, or `null` to render it as usual.
 */
export function edgeCachePlan(
  request: Request,
  buildId: string,
): EdgeCachePlan | null {
  if (request.method !== "GET") return null;
  if (request.headers.has("authorization")) return null;
  const url = new URL(request.url);
  const kind = edgeCacheKind(url.pathname);
  if (!kind) return null;
  const jar = cookies(request.headers.get("cookie"));
  if ([...jar.keys()].some((name) => !sharedCookies.has(name))) return null;
  const variant =
    kind === "page"
      ? `${pickLocale(request.headers.get("accept-language"))}~${parseTheme(jar.get(themeCookie))}`
      : "data";
  url.searchParams.set("__edge", `${buildId}~${variant}`);
  return { key: url.href };
}

/**
 * Whether a rendered response may be kept for other visitors.
 * @param response The rendered response.
 * @returns True for a 200 that sets no cookie.
 */
function storable(response: Response): boolean {
  if (response.status !== 200 || response.headers.has("set-cookie"))
    return false;
  const policy = response.headers.get("cache-control") ?? "";
  return !/(?:^|,)\s*(?:private|no-store|no-cache)\s*(?:$|,|=)/iu.test(policy);
}

/**
 * The copy that goes into the cache: stamped with when it was rendered, and
 * kept for {@link keepForSeconds} whatever the page itself says.
 * @param response The rendered response (consumed).
 * @param now Ms since the epoch.
 * @returns The copy.
 */
function toStored(response: Response, now: number): Response {
  const headers = new Headers(response.headers);
  const origin = headers.get("cache-control");
  if (origin) headers.set(originCacheControlHeader, origin);
  headers.set("cache-control", `public, max-age=${keepForSeconds}`);
  headers.set(storedAtHeader, String(now));
  headers.delete("vary");
  return new Response(response.body, { status: response.status, headers });
}

/**
 * The response the visitor gets: the cache's bookkeeping taken off, and how
 * it was answered named in {@link statusHeader}.
 * @param response A rendered or cached response (consumed).
 * @param status `HIT`, `STALE` or `MISS`.
 * @returns The response to send.
 */
function toServed(
  response: Response,
  status: "HIT" | "STALE" | "MISS",
): Response {
  const headers = new Headers(response.headers);
  const origin = headers.get(originCacheControlHeader);
  if (headers.has(storedAtHeader)) {
    if (origin) headers.set("cache-control", origin);
    else headers.delete("cache-control");
  }
  headers.delete(originCacheControlHeader);
  headers.delete(storedAtHeader);
  headers.set(statusHeader, status);
  return new Response(response.body, { status: response.status, headers });
}

/**
 * Answers a request from the edge cache when it can: a fresh copy as is, a
 * stale one at once while a new copy renders in the background, and on a
 * miss, renders it and keeps the result.
 * @param options The request, the cache, how to render the request without
 *   the cache, `waitUntil` for background work, and the time (for tests).
 * @returns The response, or `null` when the request isn't cached at all.
 */
export async function serveFromEdgeCache(options: {
  request: Request;
  buildId: string;
  cache: EdgeCacheStore;
  render: () => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
  now?: () => number;
}): Promise<Response | null> {
  const { request, cache, render, waitUntil } = options;
  const now = options.now ?? Date.now;
  const plan = edgeCachePlan(request, options.buildId);
  if (!plan) return null;

  /**
   * Keeps a rendered response, if it may be shared.
   * @param rendered The response (consumed).
   * @returns Nothing; a failed write is skipped.
   */
  const keep = async (rendered: Response): Promise<void> => {
    if (!storable(rendered)) {
      // Evict removed or newly private pages, but tolerate outages.
      if (rendered.status < 500 && rendered.status !== 429) {
        await cache.delete(plan.key).catch(() => {});
      }
      return;
    }
    await cache.put(plan.key, toStored(rendered, now())).catch(() => {});
  };

  const cached = await cache.match(plan.key).catch(() => null);
  if (cached) {
    const age = now() - Number(cached.headers.get(storedAtHeader));
    if (age >= 0 && age < freshForSeconds * 1000) {
      return toServed(cached, "HIT");
    }
    waitUntil(render().then(keep, () => {}));
    return toServed(cached, "STALE");
  }

  const rendered = await render();
  if (storable(rendered)) waitUntil(keep(rendered.clone()));
  return toServed(rendered, "MISS");
}
