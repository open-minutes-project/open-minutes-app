import {
  buildAdminJurisdictionEdit,
  normalizeAdminJurisdictionEdit,
  parseTypeId,
} from "@pma/db";

/**
 * Applies an admin's direct edit to a jurisdiction.
 * @param event The current request; `id` is a jurisdiction TypeID and the body
 *   is the edit form.
 * @returns The canonical path and whether anything changed.
 */
export default defineEventHandler(async (event) => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  const id = getRouterParam(event, "id") ?? "";
  if (!parseTypeId(id, "jurisdiction")) {
    throw createError({
      statusCode: 404,
      statusMessage: "No such jurisdiction",
    });
  }
  const parsed = normalizeAdminJurisdictionEdit(await readBody(event));
  if (!parsed.ok) {
    throw createError({
      statusCode: 422,
      statusMessage: "Check the place details",
      data: { errors: parsed.errors },
    });
  }
  const statements = await buildAdminJurisdictionEdit(
    useDb(event),
    id,
    parsed.changes,
    { actor: actorOf(admin), now: new Date().toISOString() },
  );
  if (!statements) {
    throw createError({
      statusCode: 404,
      statusMessage: "No such jurisdiction",
    });
  }
  await runBatch(event, statements);
  return {
    id,
    changed: statements.length > 0,
    path: jurisdictionPath({ id, name: parsed.changes.name }),
  };
});
