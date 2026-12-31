import { favoriteBodyIds, favoriteMeetings, listFavoriteNews } from "@pma/db";

/**
 * What the site lately found for the signed-in person's favorites.
 * @param event The current request.
 * @returns How many favorites they have, the news by day, whether older days
 *   were left out, when this was read, and the next meeting if there's no news.
 */
export default defineEventHandler(async (event) => {
  const user = await favoritesOwner(event);
  const db = useDb(event);
  const asOf = new Date().toISOString();
  const [ids, { days, cut }] = await Promise.all([
    favoriteBodyIds(db, user.id),
    listFavoriteNews(db, user.id, asOf),
  ]);
  // A rescheduled meeting won't take place then, so look past a few.
  const ahead =
    days.length === 0 ? await favoriteMeetings(db, user.id, 10, asOf) : [];
  const next = ahead.find((m) => m.status !== "rescheduled");
  return {
    asOf,
    total: ids.length,
    cut,
    next: next ? Object.assign(next, { path: meetingPath(next) }) : null,
    days: days.map(({ date, bodies }) => ({
      date,
      bodies: bodies.map(({ body, entries, more }) => ({
        body: Object.assign(body, { path: bodyPath(body) }),
        more,
        entries: entries.map(({ meeting, items }) => ({
          items,
          meeting: Object.assign(meeting, { path: meetingPath(meeting) }),
        })),
      })),
    })),
  };
});
