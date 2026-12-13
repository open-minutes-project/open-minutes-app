import { listPressItems } from "@pma/db";

/**
 * Every press item with its links, newest article first.
 * @param event The current request.
 * @returns The items, each link with its label and page.
 */
export default defineEventHandler(async (event) => {
  const items = await listPressItems(useDb(event));
  return items.map((item) =>
    Object.assign(item, {
      links: item.links.map((link) =>
        Object.assign(
          { id: link.id, addedBy: link.addedBy, addedAt: link.addedAt },
          describeTarget(link),
        ),
      ),
    }),
  );
});
