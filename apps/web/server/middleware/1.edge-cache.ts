import { localHosts } from "../utils/hosts";

/** Workers' default cache; absent in Node and on hosts without the Cache API. */
const defaultCache = (
  globalThis as { caches?: CacheStorage & { default?: Cache } }
).caches?.default;

/**
 * Answers anonymous visitors' public pages and data from the edge cache
 * (`server/utils/edge-cache.ts`). On a miss, or to refresh a stale copy, it
 * renders the request again in-process, marked so this middleware lets that
 * render through. Off on local hosts (dev and e2e), which always render.
 * @param event The current request.
 * @returns A cached or freshly rendered response, or nothing to render as usual.
 */
export default defineEventHandler(async (event) => {
  if (!defaultCache || event.context.edgeCacheFill) return;
  const url = getRequestURL(event);
  if (localHosts.has(url.hostname)) return;

  const headers = new Headers(event.headers);
  const request = new Request(url, { method: event.method, headers });
  const nitroApp = useNitroApp();
  const response = await serveFromEdgeCache({
    request,
    buildId: useRuntimeConfig(event).app.buildId,
    cache: {
      delete: (key) => defaultCache.delete(key),
      match: (key) => defaultCache.match(key),
      put: (key, value) => defaultCache.put(key, value),
    },
    render: () =>
      nitroApp.localFetch(url.pathname + url.search, {
        method: "GET",
        headers,
        host: url.hostname,
        protocol: url.protocol,
        // Nitro copies `_platform` onto the inner request's context: the same
        // bindings, plus the flag that skips this middleware.
        context: {
          // oxlint-disable-next-line no-underscore-dangle -- Nitro's name
          _platform: { ...event.context._platform, edgeCacheFill: true },
          waitUntil: event.context.waitUntil,
        },
      } as RequestInit),
    waitUntil: (promise) => event.waitUntil(promise),
  });
  return response ?? undefined;
});
