import { createAuth, isAdmin, type Auth, type SessionUser } from "@pma/auth";
import type { H3Event } from "h3";

/**
 * Better Auth for this request, backed by the `DB` binding and the
 * `BETTER_AUTH_SECRET` secret.
 * @param event The current request.
 * @returns The auth instance.
 */
export function useAuth(event: H3Event): Auth {
  const secret = event.context.cloudflare?.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw createError({
      statusCode: 500,
      statusMessage: "Secret `BETTER_AUTH_SECRET` is missing",
    });
  }
  return createAuth({
    db: useDb(event),
    secret,
    baseURL: getRequestURL(event).origin,
  });
}

/**
 * The signed-in user for this request, if any.
 * @param event The current request.
 * @returns The user, or `null` when signed out.
 */
export async function getSessionUser(
  event: H3Event,
): Promise<SessionUser | null> {
  const session = await useAuth(event).api.getSession({
    headers: event.headers,
  });
  return session?.user ?? null;
}

/**
 * Stops the request unless an admin is signed in.
 * @param event The current request.
 * @returns The admin user.
 */
export async function requireAdmin(event: H3Event): Promise<SessionUser> {
  const user = await getSessionUser(event);
  if (!user) {
    throw createError({ statusCode: 401, statusMessage: "Sign in required" });
  }
  if (!isAdmin(user)) {
    throw createError({ statusCode: 403, statusMessage: "Admins only" });
  }
  return user;
}
