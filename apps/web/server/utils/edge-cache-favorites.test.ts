import { expect, it } from "vitest";

import { edgeCacheKind, serveFromEdgeCache } from "./edge-cache.ts";

const cookie = "better-auth.session_token=abc";

/**
 * A site with an edge cache, whose pages say whose favorites they show.
 * @returns A way to visit it, and what the cache holds.
 */
function site() {
  const kept = new Map<string, Response>();
  const visit = async (path: string, headers: Record<string, string> = {}) => {
    const waiting: Promise<unknown>[] = [];
    const request = new Request(`https://site.example${path}`, { headers });
    const render = () =>
      Promise.resolve(
        headers.cookie
          ? new Response("Favorite", {
              headers: { "cache-control": "private, no-store" },
            })
          : new Response("Add to favorites"),
      );
    const response = await serveFromEdgeCache({
      request,
      buildId: "test",
      cache: {
        delete: (key) => Promise.resolve(kept.delete(key)),
        match: (key) => Promise.resolve(kept.get(key)?.clone()),
        put: (key, copy) => Promise.resolve(void kept.set(key, copy)),
      },
      render,
      waitUntil: (promise) => waiting.push(promise),
    });
    await Promise.all(waiting);
    // Without an answer from the cache, the site renders the page itself.
    return await (response ?? (await render())).text();
  };
  return { visit, kept };
}

it.each(["/", "/bodies/3/city-council"])(
  "never gives a signed-out visitor someone's favorites on %s",
  async (path) => {
    const { visit, kept } = site();
    expect(await visit(path, { cookie })).toBe("Favorite");
    expect(kept.size).toBe(0);
    expect(await visit(path)).toBe("Add to favorites");
    expect(kept.size).toBe(1);
    expect(await visit(path, { cookie })).toBe("Favorite");
    expect(await visit(path)).toBe("Add to favorites");
  },
);

it.each([
  "/favorites",
  "/favorites/new",
  "/favorites/change",
  "/api/favorites",
  "/api/favorites/ids",
  "/api/favorites/news",
  "/api/favorites/upcoming",
])("doesn't cache %s", (path) => {
  expect(edgeCacheKind(path)).toBeNull();
});
