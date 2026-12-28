/**
 * Reuses a very large web page for a few minutes. Some platforms list a whole
 * archive on one page and have no page per meeting (Granicus: 10 MB), so a
 * plugin reads the same page again for every meeting it imports.
 */
import type { PluginFetch } from "@pma/source-sdk";

/** Smaller pages are fetched again: that's cheap, and always current. */
const MIN_BYTES = 1_000_000;

/** Larger ones aren't kept: the Worker has 128 MB. */
const MAX_BYTES = 24_000_000;

/** How long a page is reused: about as long as one import run. */
const REUSE_MS = 10 * 60_000;

/** The page kept. Only one, to bound memory. */
interface KeptPage {
  key: string;
  body: ArrayBuffer;
  contentType: string;
  until: number;
}

/**
 * Whether a response could be a page worth keeping. A redirected one isn't:
 * a copy couldn't say where it came from.
 * @param response The response.
 * @returns True for an HTML page that came straight from its address.
 */
function isPage(response: Response): boolean {
  const type = response.headers.get("content-type") ?? "";
  return (
    response.status === 200 &&
    !response.redirected &&
    /^text\/html\b/iu.test(type) &&
    Number(response.headers.get("content-length") ?? "0") <= MAX_BYTES
  );
}

/**
 * Wraps a fetch so that the last very large page is reused.
 * @param fetch The fetch to wrap.
 * @param now The clock, in epoch milliseconds.
 * @returns The fetch.
 */
export function reuseLargePage(
  fetch: PluginFetch,
  now: () => number = Date.now,
): PluginFetch {
  let kept: KeptPage | undefined;
  return async (input, init) => {
    if ((init?.method ?? "GET").toUpperCase() !== "GET") {
      return await fetch(input, init);
    }
    const key = `${init?.redirect ?? "follow"} ${String(input)}`;
    if (kept && now() >= kept.until) kept = undefined;
    if (kept?.key === key) {
      return new Response(kept.body, {
        headers: { "content-type": kept.contentType },
      });
    }
    const response = await fetch(input, init);
    if (!isPage(response)) return response;
    const contentType = response.headers.get("content-type") ?? "text/html";
    const body = await response.clone().arrayBuffer();
    if (body.byteLength >= MIN_BYTES && body.byteLength <= MAX_BYTES) {
      kept = { key, body, contentType, until: now() + REUSE_MS };
    }
    return response;
  };
}
