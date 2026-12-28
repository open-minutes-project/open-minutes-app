import type { H3Event } from "h3";

import { ToolError, type ApiRequest, type CallApi } from "../mcp/tool.ts";
import type { SignIn } from "./auth.ts";

/** An error as Nitro sends it, with this API's lists of problems. */
interface ApiFailure {
  statusMessage?: string;
  data?: { issues?: string[]; errors?: Record<string, string> };
}

/**
 * Explains a refused request in the API's own words.
 * @param response The refusal.
 * @returns What went wrong, with each problem on its own line.
 */
export async function describeFailure(response: Response): Promise<string> {
  const failure = (await response.json().catch(() => ({}))) as ApiFailure;
  // A crash's message isn't written for people, and may hold internals.
  if (response.status >= 500 && response.status !== 503) {
    return "Something went wrong on the site. Try again, or check the logs.";
  }
  const problems = [
    ...(failure.data?.issues ?? []),
    ...Object.entries(failure.data?.errors ?? {}).map(
      ([field, problem]) => `${field}: ${problem}`,
    ),
  ];
  const summary =
    failure.statusMessage || `Refused with status ${response.status}`;
  return [summary, ...problems.map((p) => `- ${p}`)].join("\n");
}

/**
 * Calls this site's API in-process, so MCP tools go through the same routes
 * as the pages: as an admin already checked by `withMcpAdmin`, or as an
 * anonymous visitor, who gets only what the site publishes.
 * @param event The MCP request.
 * @param signIn The admin's sign-in, marked `delegated`; null for a visitor.
 * @returns A function that makes one API request.
 */
export function useAdminApi(event: H3Event, signIn: SignIn | null): CallApi {
  const { hostname, protocol } = getRequestURL(event);
  const nitroApp = useNitroApp();
  // oxlint-disable-next-line no-underscore-dangle -- Nitro's name
  const platform = event.context._platform;
  return async ({ method = "GET", path, query, body, headers }: ApiRequest) => {
    const search = new URLSearchParams(
      Object.entries(query ?? {}).flatMap(([key, value]) =>
        value === undefined ? [] : [[key, String(value)]],
      ),
    ).toString();
    const response = await nitroApp.localFetch(
      search ? `${path}?${search}` : path,
      {
        method,
        headers: { "content-type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        host: hostname,
        // Without the colon `URL` gives it, or the site's own HTTPS redirect
        // answers instead of the API.
        protocol: protocol.replace(":", ""),
        // Nitro copies `_platform` onto the inner request's context: the same
        // bindings, the caller for `getSignIn`, and the flag that skips
        // the edge cache so an admin sees current data. Only code in this
        // Worker can set these; nothing in an outside request reaches them.
        context: {
          // oxlint-disable-next-line no-underscore-dangle -- Nitro's name
          _platform: {
            ...platform,
            edgeCacheFill: true,
            signIn,
          },
          waitUntil: event.context.waitUntil,
        },
      } as RequestInit,
    );
    if (!response.ok) throw new ToolError(await describeFailure(response));
    return response.status === 204 ? null : await response.json();
  };
}
