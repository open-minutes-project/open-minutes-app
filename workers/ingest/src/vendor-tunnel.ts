/**
 * The vendor tunnel (ADR 0023): requests for Metro's Legistar records leave
 * through a Cloudflare Tunnel on an admin's computer, because Legistar refuses
 * Cloudflare Workers' own addresses. The tunnel could reach anything that
 * computer can, its home network included, so only the URLs listed here may
 * use it, and every redirect is checked again.
 */
import type { PluginFetch } from "@pma/source-sdk";

/** The tunnel's binding (`VENDOR_TUNNEL` in `cloudflare.config.ts`). */
export type VendorTunnel = Pick<Fetcher, "fetch">;

/** Hosts whose requests use the tunnel, and the paths allowed on each. */
const TUNNELED: ReadonlyMap<string, RegExp> = new Map([
  // Legistar's API is shared by every client; only Metro's records, and the
  // robots.txt the polite fetch reads first.
  ["webapi.legistar.com", /^\/(?:v1\/oregonmetro\/|robots\.txt$)/iu],
  ["oregonmetro.legistar.com", /^\//u],
  ["oregonmetro.legistar1.com", /^\//u],
]);

const MAX_REDIRECTS = 5;
const REDIRECTS: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

/**
 * Whether a request may use the tunnel.
 * @param url The URL.
 * @param method The HTTP method.
 * @returns True for reads of the listed records over HTTPS.
 */
export function usesTunnel(url: URL, method = "GET"): boolean {
  const verb = method.toUpperCase();
  return (
    (verb === "GET" || verb === "HEAD") &&
    url.protocol === "https:" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    (TUNNELED.get(url.hostname)?.test(url.pathname) ?? false)
  );
}

/**
 * Sends one request through the tunnel, without following redirects.
 * @param tunnel The tunnel.
 * @param url The URL.
 * @param init Request options.
 * @returns The response.
 */
async function sendThroughTunnel(
  tunnel: VendorTunnel,
  url: URL,
  init: RequestInit,
): Promise<Response> {
  try {
    return await tunnel.fetch(url.href, { ...init, redirect: "manual" });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Couldn't reach ${url.hostname} through the vendor tunnel; is its computer awake? ${reason}`,
      { cause: error },
    );
  }
}

/**
 * Builds the network the polite fetch uses. Listed URLs go through the tunnel
 * and never fall back to a direct request; everything else goes out directly.
 * @param getTunnel Finds the tunnel; without one, every request is direct.
 * @param direct The ordinary network.
 * @returns A fetch.
 */
export function createTunnelFetch(
  getTunnel: () => VendorTunnel | undefined,
  direct: PluginFetch = (input, init) => globalThis.fetch(input, init),
): PluginFetch {
  return async (input, init = {}) => {
    const tunnel = getTunnel();
    let url = new URL(String(input));
    if (!tunnel || !usesTunnel(url, init.method)) {
      return await direct(input, init);
    }
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      // oxlint-disable-next-line no-await-in-loop -- each redirect depends on the last
      const response = await sendThroughTunnel(tunnel, url, init);
      const location = response.headers.get("location");
      if (
        !REDIRECTS.has(response.status) ||
        location === null ||
        init.redirect === "manual"
      ) {
        return response;
      }
      // oxlint-disable-next-line no-await-in-loop -- as above
      await response.body?.cancel();
      if (init.redirect === "error") {
        throw new TypeError(`${url.href} redirected`);
      }
      url = new URL(location, url);
      // oxlint-disable-next-line no-await-in-loop -- as above
      if (!usesTunnel(url, init.method)) return await direct(url.href, init);
    }
    throw new TypeError(`Too many redirects from ${String(input)}`);
  };
}

let current: VendorTunnel | undefined;

/**
 * Sets the tunnel for this isolate, as the Worker starts.
 * @param tunnel The binding, or undefined when the tunnel is off.
 */
export function setVendorTunnel(tunnel: VendorTunnel | undefined): void {
  current = tunnel;
}

/**
 * The tunnel for this isolate.
 * @returns The binding, or undefined when the tunnel is off.
 */
export function vendorTunnel(): VendorTunnel | undefined {
  return current;
}
