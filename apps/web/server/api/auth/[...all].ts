/**
 * Better Auth's endpoints (`/api/auth/sign-in/email`, `/sign-out`,
 * `/get-session`…). Sign-up is disabled in `@pma/auth`.
 * @param event The current request.
 * @returns Better Auth's response.
 */
export default defineEventHandler((event) =>
  useAuth(event).handler(toWebRequest(event)),
);
