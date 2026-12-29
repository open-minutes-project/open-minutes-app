import { getBody, getBodyLastVerifiedAt } from "@pma/db";

export default defineEventHandler(async (event) => {
  publicQuery(event, []);
  const db = useDb(event);
  const b = publicRecord(await getBody(db, getRouterParam(event, "id") ?? ""));
  return {
    id: b.id,
    name: b.name,
    jurisdiction: b.jurisdiction,
    timeZone: b.timeZone,
    url: siteOrigin(event) + bodyPath(b),
    sourceUrl: b.url,
    lastVerifiedAt: await getBodyLastVerifiedAt(db, b.id),
  };
});
