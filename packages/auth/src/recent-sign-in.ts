import type { GenericEndpointContext } from "better-auth";
import { APIError, getSessionFromCtx } from "better-auth/api";

import { isFresh, type AssuredUser } from "./assurance.ts";
import { roleOf } from "./roles.ts";

/**
 * The signed-in person, when they may change how they sign in: anyone but an
 * admin, who signed in within the last few minutes.
 * @param ctx The request.
 * @returns Their account and session; throws to refuse.
 */
export async function requireRecentSignIn(ctx: GenericEndpointContext) {
  ctx.setHeader("cache-control", "no-store");
  const current = await getSessionFromCtx(ctx);
  if (!current) throw new APIError("UNAUTHORIZED");
  const user = current.user as typeof current.user & AssuredUser;
  const role = roleOf(user);
  if (role === "public" || role === "admin") throw new APIError("FORBIDDEN");
  if (!isFresh(user, current.session, "required", new Date())) {
    throw new APIError("FORBIDDEN", {
      code: "FRESH_SIGN_IN_NEEDED",
      message: "Sign in again first",
    });
  }
  return { user, session: current.session };
}
