import { MCP_AUTH_ENDPOINTS } from "@pma/auth/mcp";
import { buildSecurityEvent } from "@pma/db";
import type { H3Event } from "h3";

import {
  blocksDeviceAuthorizationEndpoint,
  normalizeDeviceTokenRequest,
} from "../../utils/device-authorization-http";

/**
 * Takes an admin's answer to an app asking to connect, and records it. It
 * takes a recent code (ADR 0024), since the app keeps its access after this
 * session ends.
 * @param event The current request.
 * @returns Where to send the admin next.
 */
async function answerConsent(event: H3Event): Promise<Response> {
  const request = toWebRequest(event);
  const answer = (await request
    .clone()
    .json()
    .catch(() => ({}))) as {
    accept?: boolean;
    scope?: string;
    oauth_query?: string;
  };
  // Turning an app away needs no code.
  const admin =
    answer.accept === false
      ? await requireAdminInPerson(event)
      : await requireFreshAdmin(event);
  const response = await useMcpAuth(event).handler(request);
  const asked = new URLSearchParams(answer.oauth_query ?? "");
  await runBatch(event, [
    buildSecurityEvent(useDb(event), {
      actor: actorOf(admin),
      action: "mcp.connect",
      outcome: answer.accept
        ? response.ok
          ? "succeeded"
          : "failed"
        : "refused",
      detail: {
        clientId: asked.get("client_id"),
        scopes: (answer.scope ?? asked.get("scope") ?? "").split(" "),
      },
      now: new Date().toISOString(),
    }),
  ]);
  return response;
}

/**
 * Starts an app's sign-in. An app that's already approved is let straight
 * back in, so a session that owes a second factor is treated as signed out
 * and goes to the approval page, which asks for it.
 * @param event The current request.
 * @returns A redirect to the app or to the approval page.
 */
async function authorizeApp(event: H3Event): Promise<Response> {
  const request = toWebRequest(event);
  const signIn = await getSignIn(event);
  if (signIn && !signIn.need) return useMcpAuth(event).handler(request);
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  return useMcpAuth(event).handler(new Request(request, { headers }));
}

/**
 * Better Auth's endpoints (`/api/auth/sign-in/email`, `/sign-out`,
 * `/get-session`…). Creating an account takes a ticket from
 * `/api/sign-up-ticket` (ADR 0026). Browser verification
 * and approval of device codes go through the admin-only app endpoints. The
 * few OAuth endpoints MCP clients use have their own instance (ADR 0019),
 * and only an admin may approve a client.
 * @param event The current request.
 * @returns Better Auth's response.
 */
export default defineEventHandler(async (event) => {
  const pathname = getRequestURL(event).pathname;
  if (MCP_AUTH_ENDPOINTS.has(pathname)) {
    if (pathname.endsWith("/consent")) return await answerConsent(event);
    if (pathname.endsWith("/authorize")) return await authorizeApp(event);
    return useMcpAuth(event).handler(toWebRequest(event));
  }
  if (blocksDeviceAuthorizationEndpoint(pathname)) {
    throw createError({ statusCode: 404, statusMessage: "Not found" });
  }
  const request = await normalizeDeviceTokenRequest(
    toWebRequest(event),
    pathname,
  );
  return useAuth(event).handler(request);
});
