import { parseTypeId } from "@pma/db";
import type { H3Event } from "h3";

/**
 * Replaces a press item's fields and links. Links that stay keep who added
 * them and when.
 * @param event The current request; `id` is a press item TypeID.
 * @returns The item's ID.
 */
export default defineEventHandler(async (event): Promise<{ id: string }> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) event.context.admin = await requireAdmin(event);
  const id = await requirePressItem(event);
  const input = await readPressInput(event);
  return { id: await savePressItem(event, input, id) };
});

/**
 * The press item the route names.
 * @param event The current request.
 * @returns Its ID; throws 404 if there's no such item.
 */
async function requirePressItem(event: H3Event): Promise<string> {
  const id = getRouterParam(event, "id") ?? "";
  const exists =
    parseTypeId(id, "press_item") &&
    (await useDb(event)
      .selectFrom("press_item")
      .select("id")
      .where("id", "=", id)
      .executeTakeFirst());
  if (!exists) {
    throw createError({ statusCode: 404, statusMessage: "No such press item" });
  }
  return id;
}
