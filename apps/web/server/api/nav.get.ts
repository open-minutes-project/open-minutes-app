import { getNavContext, type NavPlace } from "@pma/db";

const kinds = new Set<NavPlace["kind"]>(["jurisdiction", "body", "meeting"]);

/**
 * The sidebar's context for a page: its jurisdiction and a short list of that
 * jurisdiction's bodies. Never the whole site, which may hold thousands.
 * @param event The current request; `kind` and `id` name the record in view.
 * @returns The context with canonical paths, or `null` outside any jurisdiction.
 */
export default defineEventHandler(async (event) => {
  const { kind, id } = getQuery(event);
  if (typeof id !== "string" || !kinds.has(kind as NavPlace["kind"])) {
    return null;
  }
  const nav = await getNavContext(useDb(event), {
    kind: kind as NavPlace["kind"],
    id,
  });
  if (!nav) return null;
  return {
    jurisdiction: Object.assign(nav.jurisdiction, {
      path: jurisdictionPath(nav.jurisdiction),
    }),
    bodyId: nav.bodyId,
    bodies: nav.bodies.map((b) => Object.assign(b, { path: bodyPath(b) })),
    total: nav.total,
  };
});
