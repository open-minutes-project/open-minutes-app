import { listPressItems, parseTypeId } from "@pma/db";

/**
 * One press item with its links, for its edit page.
 * @param event The current request; `id` is a press item TypeID.
 * @returns The item, each link with its label and page.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const [item] = parseTypeId(id, "press_item")
    ? await listPressItems(useDb(event), id)
    : [];
  if (!item) {
    throw createError({ statusCode: 404, statusMessage: "No such press item" });
  }
  return Object.assign(item, {
    links: item.links.map((link) =>
      Object.assign(
        { id: link.id, addedBy: link.addedBy, addedAt: link.addedAt },
        describeTarget(link),
      ),
    ),
  });
});
