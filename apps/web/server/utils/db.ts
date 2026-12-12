import { createDb, type Db } from "@pma/db";
import type { H3Event } from "h3";

/**
 * Typed Kysely instance for this request's D1 binding. Works in `nuxt dev`
 * (Nitro emulates bindings from `wrangler.jsonc`) and on Workers.
 * @param event The current request.
 * @returns A Kysely instance backed by the `DB` binding.
 */
export function useDb(event: H3Event): Db {
  const database = event.context.cloudflare?.env.DB;
  if (!database) {
    throw createError({
      statusCode: 500,
      statusMessage: "D1 binding `DB` is missing",
    });
  }
  return createDb(database);
}
