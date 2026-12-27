import { MCP_AUTH_ENDPOINTS } from "@pma/auth/mcp";

import {
  blocksDeviceAuthorizationEndpoint,
  normalizeDeviceTokenRequest,
} from "../../utils/device-authorization-http";

/**
 * Better Auth's endpoints (`/api/auth/sign-in/email`, `/sign-out`,
 * `/get-session`…). Sign-up is disabled in `@pma/auth`. Browser verification
 * and approval of device codes go through the admin-only app endpoints. The
 * few OAuth endpoints MCP clients use have their own instance (ADR 0019),
 * and only an admin may approve a client.
 * @param event The current request.
 * @returns Better Auth's response.
 */
export default defineEventHandler(async (event) => {
  const pathname = getRequestURL(event).pathname;
  if (MCP_AUTH_ENDPOINTS.has(pathname)) {
    if (pathname.endsWith("/consent")) await requireAdmin(event);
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
