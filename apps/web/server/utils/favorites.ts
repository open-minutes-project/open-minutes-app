import type { SessionUser } from "@pma/auth";
import { takeRateLimit } from "@pma/db";
import type { H3Event } from "h3";

/** How often an account may change its favorites. */
const changes = { windowMs: 60 * 60 * 1000, max: 100 };

/**
 * The signed-in owner of the favorites asked for, whose answer nothing may
 * keep a copy of.
 * @param event The current request.
 * @returns The user, or 401 when signed out.
 */
export async function favoritesOwner(event: H3Event): Promise<SessionUser> {
  setResponseHeader(event, "cache-control", "private, no-store");
  return await requireCan(event, "favorites:manage");
}

/**
 * Counts one change against an account's hourly limit.
 * @param event The current request.
 * @param userId The account.
 * @returns `false` once it's over the limit.
 */
export async function takeFavoriteChange(
  event: H3Event,
  userId: string,
): Promise<boolean> {
  const limit = { ...changes, now: new Date() };
  return await takeRateLimit(useDb(event), `favorites:${userId}`, limit);
}
