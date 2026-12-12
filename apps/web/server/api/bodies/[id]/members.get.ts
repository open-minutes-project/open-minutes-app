import { listCurrentMembers, parseTypeId } from "@pma/db";

/**
 * A body's current members.
 * @param event The current request; `id` is a body TypeID.
 * @returns Members, chairs first, each with their page's path.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  if (!parseTypeId(id, "body")) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  const members = await listCurrentMembers(useDb(event), id);
  return members.map((m) =>
    Object.assign(m, {
      person: Object.assign(m.person, { path: personPath(m.person) }),
    }),
  );
});
