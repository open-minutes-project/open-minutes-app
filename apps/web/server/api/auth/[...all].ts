import { blocksDeviceAuthorizationEndpoint } from "../../utils/device-authorization-errors";

/**
 * Better Auth's endpoints (`/api/auth/sign-in/email`, `/sign-out`,
 * `/get-session`…). Sign-up is disabled in `@pma/auth`. Browser verification
 * and approval of device codes go through the admin-only app endpoints.
 * @param event The current request.
 * @returns Better Auth's response.
 */
export default defineEventHandler((event) => {
  if (blocksDeviceAuthorizationEndpoint(getRequestURL(event).pathname)) {
    throw createError({ statusCode: 404, statusMessage: "Not found" });
  }
  return useAuth(event).handler(toWebRequest(event));
});
