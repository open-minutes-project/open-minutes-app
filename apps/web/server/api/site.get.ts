import { getMeta } from "@pma/db";

/**
 * Site details read from D1.
 * @param event The current request.
 * @returns The site name, or `null` if it isn't set.
 */
export default defineEventHandler(async (event) => {
  const name = await getMeta(useDb(event), "site_name");
  return { name: name ?? null };
});
