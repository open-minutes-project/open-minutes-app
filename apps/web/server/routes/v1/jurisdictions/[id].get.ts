import { getJurisdiction } from "@pma/db";

export default defineEventHandler(async (event) => {
  const { page = "1" } = publicQuery(event, ["page"]);
  const j = publicRecord(
    await getJurisdiction(useDb(event), getRouterParam(event, "id") ?? ""),
  );
  const origin = siteOrigin(event);
  const pageSize = 25;
  return {
    id: j.id,
    name: j.name,
    state: j.state,
    url: origin + jurisdictionPath(j),
    sourceUrl: j.url,
    page: Number(page),
    pageSize,
    total: j.bodies.length,
    bodies: j.bodies
      .slice((Number(page) - 1) * pageSize, Number(page) * pageSize)
      .map((b) => ({ id: b.id, name: b.name, url: origin + bodyPath(b) })),
  };
});
