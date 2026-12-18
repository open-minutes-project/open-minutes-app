import { listSourcePage, type SourceListPage } from "@pma/db";

import { parseSourceQuery } from "../../../../shared/utils/source-query.ts";

/**
 * One page of sources, failing ones first, searched and filtered by the
 * query: `q` (part of a name), `plugin`, `place` (a jurisdiction), `health`
 * and `page`.
 * @param event The current request.
 * @returns The page, with what the filters can choose from.
 */
export default defineEventHandler(async (event): Promise<SourceListPage> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  setResponseHeader(event, "cache-control", "no-store");
  const query = parseSourceQuery(getQuery(event));
  return await listSourcePage(useDb(event), {
    q: query.q,
    pluginId: query.plugin,
    placeId: query.place,
    ...(query.health ? { health: query.health } : {}),
    page: query.page,
  });
});
