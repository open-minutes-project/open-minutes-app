import { favoriteBodyIds } from "@pma/db";

/**
 * Which bodies are the signed-in person's favorites. All of them, so that no
 * address names the body being asked about.
 * @param event The current request.
 * @returns The bodies' IDs.
 */
export default defineEventHandler(async (event) => {
  const user = await favoritesOwner(event);
  return await favoriteBodyIds(useDb(event), user.id);
});
