import { describe, expect, it } from "vitest";

import {
  edgeCacheKind,
  edgeCachePlan,
  freshForSeconds,
  serveFromEdgeCache,
  type EdgeCacheStore,
} from "./edge-cache.ts";

const origin = "https://openminutesproject.org";

/**
 * A GET request to the site.
 * @param path Path and query.
 * @param headers Request headers.
 * @returns The request.
 */
function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`${origin}${path}`, { headers });
}

/**
 * An in-memory stand-in for the Cache API.
 * @returns The store and its entries.
 */
function memoryCache(): EdgeCacheStore & { entries: Map<string, Response> } {
  const entries = new Map<string, Response>();
  return {
    entries,
    delete: (key) => Promise.resolve(entries.delete(key)),
    match: (key) => Promise.resolve(entries.get(key)?.clone()),
    put: (key, response) => {
      entries.set(key, response);
      return Promise.resolve();
    },
  };
}

/**
 * The kind of each path, for comparing against what's expected.
 * @param paths URL paths.
 * @returns Each path with its kind.
 */
const kinds = (paths: string[]) =>
  Object.fromEntries(paths.map((path) => [path, edgeCacheKind(path)]));

/**
 * Each path paired with one kind.
 * @param paths URL paths.
 * @param kind The kind they all should be.
 * @returns Each path with that kind.
 */
const all = (paths: string[], kind: ReturnType<typeof edgeCacheKind>) =>
  Object.fromEntries(paths.map((path) => [path, kind]));

const pages = [
  "/",
  "/search",
  "/find",
  "/jurisdictions/7/happy-valley",
  "/bodies/3/city-council",
  "/bodies/3/coverage",
  "/meetings/9/regular-meeting",
  "/meetings/9/transcript",
];

const data = [
  "/api/site",
  "/api/directory",
  "/api/bodies",
  "/api/meetings/9",
  "/api/bodies/3/meetings",
  "/api/search/bodies",
  "/v1/search",
  "/v1/meetings/meeting_1/transcript",
  "/bodies/3/calendar.ics",
  "/bodies/3/feed.xml",
  "/bodies/3/record.md",
  "/meetings/4/record.md",
  "/robots.txt",
  "/sitemap.xml",
  "/sitemaps/meetings-2.xml",
];

const uncached = [
  // Redirects to the finder.
  "/bodies",
  "/jurisdictions",
  "/meetings/9/suggest",
  "/places/suggest",
  "/account",
  "/request-tracking",
  "/api/tracking",
  "/api/nearby",
  "/admin",
  "/admin/sources",
  "/review",
  "/sign-in",
  "/subscriptions/confirm",
  "/api/viewer",
  "/api/account",
  "/api/admin/sources",
  "/api/auth/session",
  "/api/meetings/9/a/b",
  "/meetings/9/a/b",
];

describe("edgeCacheKind", () => {
  it("caches public pages", () => {
    expect(kinds(pages)).toEqual(all(pages, "page"));
  });

  it("caches public data and feeds", () => {
    expect(kinds(data)).toEqual(all(data, "data"));
  });

  it("never caches forms, people's own pages or admin", () => {
    expect(kinds(uncached)).toEqual(all(uncached, null));
  });
});

/**
 * The cache key of one search page.
 * @param headers Request headers.
 * @returns The key, if cached.
 */
const key = (headers?: Record<string, string>) =>
  edgeCachePlan(get("/search?q=budget", headers), "test")?.key;

describe("edgeCachePlan", () => {
  it("keys pages by URL, picked locale and theme", () => {
    const us = key();
    expect(key({ "accept-language": "en-US,en;q=0.9" })).toBe(us);
    const gb = key({ "accept-language": "en-GB" });
    const dark = key({ cookie: "theme=dark" });
    expect(new Set([us, gb, dark]).size).toBe(3);
    expect(us).toContain("q=budget");
  });

  it("ignores locale for data within a build", () => {
    expect(
      edgeCachePlan(get("/api/meetings/9", { "accept-language": "de" }), "test")
        ?.key,
    ).toBe(edgeCachePlan(get("/api/meetings/9"), "test")?.key);
  });

  it("shares pages between visitors who picked different places", () => {
    expect(key({ cookie: "place=or~Happy%20Valley" })).toBe(key());
  });

  it("skips signed-in visitors and anything but GET", () => {
    const session = { cookie: "theme=dark; better-auth.session_token=abc" };
    expect(edgeCachePlan(get("/", session), "test")).toBeNull();
    expect(
      edgeCachePlan(get("/", { authorization: "Bearer x" }), "test"),
    ).toBeNull();
    const post = new Request(`${origin}/`, { method: "POST" });
    expect(edgeCachePlan(post, "test")).toBeNull();
  });
});

/**
 * A cache, a counting renderer and a clock, for serving requests in a test.
 * @returns Helpers for one test.
 */
function setup() {
  const cache = memoryCache();
  const background: Promise<unknown>[] = [];
  let renders = 0;
  let clock = 1_000_000;
  let reply = (): Response =>
    new Response(`render ${renders}`, {
      headers: { "content-type": "text/html" },
    });
  const serve = async (request = get("/")) => {
    const response = await serveFromEdgeCache({
      request,
      buildId: "test",
      cache,
      render: () => {
        renders += 1;
        return Promise.resolve(reply());
      },
      waitUntil: (promise) => background.push(promise),
      now: () => clock,
    });
    await Promise.all(background.splice(0));
    return response;
  };
  return {
    cache,
    serve,
    renders: () => renders,
    advance: (ms: number) => {
      clock += ms;
    },
    replyWith: (make: () => Response) => {
      reply = make;
    },
  };
}

describe("serveFromEdgeCache freshness", () => {
  it("renders on a miss, then serves the copy while fresh", async () => {
    const t = setup();
    const first = await t.serve();
    expect(first?.headers.get("x-edge-cache")).toBe("MISS");
    expect(await first?.text()).toBe("render 1");

    t.advance(freshForSeconds * 1000 - 1);
    const second = await t.serve();
    expect(second?.headers.get("x-edge-cache")).toBe("HIT");
    expect(await second?.text()).toBe("render 1");
    expect(second?.headers.get("cache-control")).toBeNull();
    expect(second?.headers.get("x-edge-stored-at")).toBeNull();
    expect(t.renders()).toBe(1);
  });

  it("serves a stale copy at once and refreshes it in the background", async () => {
    const t = setup();
    await t.serve();
    t.advance(freshForSeconds * 1000);
    const stale = await t.serve();
    expect(stale?.headers.get("x-edge-cache")).toBe("STALE");
    expect(await stale?.text()).toBe("render 1");
    expect(t.renders()).toBe(2);

    const next = await t.serve();
    expect(next?.headers.get("x-edge-cache")).toBe("HIT");
    expect(await next?.text()).toBe("render 2");
  });
});

describe("serveFromEdgeCache storage", () => {
  it("keeps the page's own Cache-Control for the visitor", async () => {
    const t = setup();
    t.replyWith(
      () =>
        new Response("feed", { headers: { "cache-control": "max-age=60" } }),
    );
    await t.serve(get("/bodies/3/feed.xml"));
    const hit = await t.serve(get("/bodies/3/feed.xml"));
    expect(hit?.headers.get("x-edge-cache")).toBe("HIT");
    expect(hit?.headers.get("cache-control")).toBe("max-age=60");
  });

  it("never keeps errors or responses that set cookies", async () => {
    const t = setup();
    t.replyWith(() => new Response("gone", { status: 404 }));
    await t.serve();
    t.replyWith(
      () => new Response("hi", { headers: { "set-cookie": "a=b; Path=/" } }),
    );
    await t.serve(get("/search"));
    expect(t.cache.entries.size).toBe(0);
  });

  it("leaves uncached requests to the app", async () => {
    const t = setup();
    expect(await t.serve(get("/account"))).toBeNull();
    expect(t.renders()).toBe(0);
  });
});

it("isolates cached pages and results by build", () => {
  for (const path of ["/find?q=budget", "/api/directory?q=budget"]) {
    expect(edgeCachePlan(get(path), "old")).not.toEqual(
      edgeCachePlan(get(path), "new"),
    );
  }
});

it.each(["private, max-age=120", "NO-STORE", "public, no-cache"])(
  "evicts a stale public copy after a refresh marked %s",
  async (policy) => {
    const t = setup();
    await t.serve();
    t.advance(freshForSeconds * 1000);
    t.replyWith(() => new Response("outage", { status: 503 }));
    await t.serve();
    t.replyWith(
      () =>
        new Response("restricted", { headers: { "cache-control": policy } }),
    );
    expect(await (await t.serve())?.text()).toBe("render 1");
    expect(t.cache.entries.size).toBe(0);
    expect(await (await t.serve())?.text()).toBe("restricted");
    expect(t.cache.entries.size).toBe(0);
  },
);

it.each([
  "/saved",
  "/saved/change",
  "/api/saved",
  "/api/saved/meetings/meeting_1",
])("never keeps what someone saved: %s", (path) => {
  expect(edgeCacheKind(path)).toBeNull();
});
