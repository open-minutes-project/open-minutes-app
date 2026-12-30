import { favoriteBodyIds, favoriteMeetings } from "@pma/db";

/**
 * The next few meetings of the signed-in person's favorites, for the home
 * page.
 * @param event The current request.
 * @returns How many favorites they have, and up to five meetings.
 */
export default defineEventHandler(async (event) => {
  const user = await favoritesOwner(event);
  const db = useDb(event);
  const [ids, meetings] = await Promise.all([
    favoriteBodyIds(db, user.id),
    favoriteMeetings(db, user.id, 5),
  ]);
  return {
    total: ids.length,
    meetings: meetings.map((m) => Object.assign(m, { path: meetingPath(m) })),
  };
});
