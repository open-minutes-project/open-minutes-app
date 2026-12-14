import {
  blocksDeviceAuthorizationEndpoint,
  normalizeDeviceTokenRequest,
} from "../../utils/device-authorization-errors";

/**
 * Better Auth's endpoints (`/api/auth/sign-in/email`, `/sign-out`,
 * `/get-session`…). Sign-up is disabled in `@pma/auth`. Browser verification
 * and approval of device codes go through the admin-only app endpoints.
 * @param event The current request.
 * @returns Better Auth's response.
 */
export default defineEventHandler(async (event) => {
  const pathname = getRequestURL(event).pathname;
  if (blocksDeviceAuthorizationEndpoint(pathname)) {
    throw createError({ statusCode: 404, statusMessage: "Not found" });
  }
  const request = await normalizeDeviceTokenRequest(
    toWebRequest(event),
    pathname,
  );
  return useAuth(event).handler(request);
});
