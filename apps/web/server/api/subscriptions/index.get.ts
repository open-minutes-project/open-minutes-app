import { findSubscription } from "@pma/db";

/**
 * Which body a confirm or unsubscribe link is for. Never returns the address.
 * @param event The current request: `token` in the query.
 * @returns The body, with its path, and whether the subscription is confirmed.
 */
export default defineEventHandler(async (event) => {
  const { token } = getQuery(event);
  const found =
    typeof token === "string"
      ? await findSubscription(useDb(event), token)
      : undefined;
  if (!found) {
    throw createError({ statusCode: 404, statusMessage: "No such link" });
  }
  return {
    body: {
      id: found.id,
      name: found.name,
      place: found.place,
      path: bodyPath(found),
    },
    confirmed: found.confirmed,
  };
});
