import { listBodyDirectory } from "@pma/db";

export default defineEventHandler(async (event) => {
  const { page = "1", q, state } = publicQuery(event, ["page", "q", "state"]);
  if (state && !/^[a-z]{2}$/iu.test(state))
    throw createError({
      statusCode: 400,
      statusMessage: "Expected a two-letter state",
    });
  const result = await listBodyDirectory(useDb(event), {
    page: Number(page),
    query: q,
    state: state?.toLowerCase(),
  });
  return {
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    rows: result.rows.map((b) => ({
      id: b.id,
      name: b.name,
      jurisdiction: b.jurisdiction,
      url: siteOrigin(event) + bodyPath(b),
    })),
  };
});
