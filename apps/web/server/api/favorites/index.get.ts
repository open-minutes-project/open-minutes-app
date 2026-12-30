import { listFavorites, maxFavorites } from "@pma/db";

/**
 * The signed-in person's favorite bodies, for their page only.
 * @param event The current request.
 * @returns Each body with its next and latest meetings, those meeting soonest
 *   first, and the most an account can have.
 */
export default defineEventHandler(async (event) => {
  const user = await favoritesOwner(event);
  const favorites = await listFavorites(useDb(event), user.id);
  return {
    max: maxFavorites,
    favorites: favorites.map((body) =>
      Object.assign(body, {
        path: bodyPath(body),
        next: body.next && { ...body.next, path: meetingPath(body.next) },
        latest: body.latest && {
          ...body.latest,
          path: meetingPath(body.latest),
        },
      }),
    ),
  };
});
