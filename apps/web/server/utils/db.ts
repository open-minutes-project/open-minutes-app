import { createDb, type Db } from "@pma/db";
import type { H3Event } from "h3";
import type { CompiledQuery } from "kysely";

import type { CloudflareEnv } from "../env";

/**
 * This request's D1 binding.
 * @param event The current request.
 * @returns The binding; throws 500 if it's missing.
 */
function d1(event: H3Event): CloudflareEnv["DB"] {
  const database = event.context.cloudflare?.env.DB;
  if (!database) {
    throw createError({
      statusCode: 500,
      statusMessage: "D1 binding `DB` is missing",
    });
  }
  return database;
}

/**
 * Typed Kysely instance for this request's D1 binding. Works in `nuxt dev`
 * (Nitro emulates bindings from `wrangler.jsonc`) and on Workers.
 * @param event The current request.
 * @returns A Kysely instance backed by the `DB` binding.
 */
export function useDb(event: H3Event): Db {
  return createDb(d1(event));
}

/**
 * Runs compiled Kysely queries as one D1 batch, so they all apply or none do
 * (D1 has no interactive transactions).
 * @param event The current request.
 * @param statements Queries from `.compile()`.
 * @returns Nothing.
 */
export async function runBatch(
  event: H3Event,
  statements: readonly CompiledQuery[],
): Promise<void> {
  const database = d1(event);
  await database.batch(
    statements.map((s) => database.prepare(s.sql).bind(...s.parameters)),
  );
}
