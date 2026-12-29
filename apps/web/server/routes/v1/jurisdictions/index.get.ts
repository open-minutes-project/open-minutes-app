import { listJurisdictions } from "@pma/db";

export default defineEventHandler(async (event) => {
  const { page = "1", q } = publicQuery(event, ["page", "q"]);
  const pageSize = 25;
  const rows = (await listJurisdictions(useDb(event))).filter(
    (j) => !q || j.name.toLowerCase().includes(q.toLowerCase()),
  );
  return {
    total: rows.length,
    page: Number(page),
    pageSize,
    rows: rows
      .slice((Number(page) - 1) * pageSize, Number(page) * pageSize)
      .map((j) => ({
        id: j.id,
        name: j.name,
        divisionName: j.divisionName,
        bodyCount: j.bodyCount,
        url: siteOrigin(event) + jurisdictionPath(j),
      })),
  };
});
