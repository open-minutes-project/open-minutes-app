/**
 * The polite fetch every plugin and job in this Worker uses, one per isolate
 * so per-host rate limits hold across imports. Meeting records are fetched
 * even where robots.txt disallows them (ADR 0010).
 */
import { createPoliteFetch, type PluginFetch } from "@pma/source-sdk";

import { reuseLargePage } from "./page-reuse.ts";
import { createTunnelFetch, vendorTunnel } from "./vendor-tunnel.ts";

/** Origins already logged as fetched despite robots.txt, per isolate. */
const overriddenOrigins = new Set<string>();

const base = reuseLargePage(
  createPoliteFetch({
    // Metro's Legistar goes through the vendor tunnel, when it's on (ADR 0023).
    fetch: createTunnelFetch(vendorTunnel),
    robots: "public-records",
    onRobotsOverride(url) {
      if (overriddenOrigins.has(url.origin)) return;
      overriddenOrigins.add(url.origin);
      console.log("Fetching public records despite robots.txt", url.href);
    },
  }),
);

/** Response headers that say who refused a request: the server, a CDN or a WAF. */
const refusalHeaders = [
  "server",
  "content-type",
  "cf-ray",
  "cf-mitigated",
  "x-azure-ref",
  "x-cache",
  "x-ms-request-id",
  "via",
  "retry-after",
  "www-authenticate",
] as const;

/** How much of a refusal's body to keep. */
const refusalBodyChars = 500;

/** What a refused request's response says about who refused it and why. */
export interface Refusal {
  url: string;
  status: number;
  headers: Record<string, string>;
  body: string;
}

/**
 * Whether a response is a refusal worth logging: 401, 403 or 429, where the
 * reason is in the response rather than the request.
 * @param status The response status.
 * @returns True to log it.
 */
export function isRefusal(status: number): boolean {
  return status === 401 || status === 403 || status === 429;
}

/**
 * Describes a refused response, reading a copy of its body so the caller can
 * still read the original.
 * @param url The URL requested.
 * @param response The response.
 * @returns Its status, telling headers and the start of its body.
 */
export async function describeRefusal(
  url: string,
  response: Response,
): Promise<Refusal> {
  const headers: Record<string, string> = {};
  for (const name of refusalHeaders) {
    const value = response.headers.get(name);
    if (value !== null) headers[name] = value;
  }
  let body = "";
  try {
    body = (await response.clone().text()).slice(0, refusalBodyChars);
  } catch {
    // An unreadable body still leaves the status and headers.
  }
  return { url, status: response.status, headers, body };
}

/**
 * The polite fetch, logging refusals (401, 403, 429) so the Worker's logs say
 * why a vendor turned it away.
 * @param input The URL.
 * @param init Request options.
 * @returns The response, unchanged.
 */
export const politeFetch: PluginFetch = async (input, init) => {
  const response = await base(input, init);
  if (isRefusal(response.status)) {
    const refusal = await describeRefusal(String(input), response);
    console.warn("Request refused", JSON.stringify(refusal));
  }
  return response;
};
