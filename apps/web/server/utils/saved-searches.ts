import type { SessionUser } from "@pma/auth";
import { takeRateLimit, type SavedSearch } from "@pma/db";
import type { H3Event } from "h3";

/** How often an account may save or remove a search. */
const changes = { windowMs: 60 * 60 * 1000, max: 30 };

/**
 * The signed-in owner of the saved searches asked for, whose answer nothing
 * may keep a copy of.
 * @param event The current request.
 * @returns The user, or 401 when signed out.
 */
export async function searchesOwner(event: H3Event): Promise<SessionUser> {
  setResponseHeader(event, "cache-control", "private, no-store");
  return await requireCan(event, "searches:manage");
}

/**
 * Counts one change against an account's hourly limit.
 * @param event The current request.
 * @param userId The account.
 * @returns `false` once it's over the limit.
 */
export async function takeSearchChange(
  event: H3Event,
  userId: string,
): Promise<boolean> {
  const limit = { ...changes, now: new Date() };
  return await takeRateLimit(useDb(event), `searches:${userId}`, limit);
}

/**
 * The search page for a saved search, newest meetings first.
 * @param search The saved search.
 * @returns Its path and query.
 */
export function savedSearchPath(search: SavedSearch): string {
  const query = new URLSearchParams({ q: search.query });
  if (search.jurisdiction) query.set("jurisdiction", search.jurisdiction.id);
  if (search.body) query.set("body", search.body.id);
  if (search.artifactType) query.set("type", search.artifactType);
  if (search.transcript) query.set("transcript", search.transcript);
  query.set("sort", "newest");
  return `/search?${query.toString()}`;
}
