import {
  bodyParentError,
  buildAdminBodyEdit,
  normalizeAdminBodyEdit,
  parseTypeId,
} from "@pma/db";

/**
 * Applies an admin's direct edit to a public body.
 * @param event The current request; `id` is a body TypeID and the body is the
 *   edit form.
 * @returns The canonical path and whether anything changed.
 */
export default defineEventHandler(async (event) => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  const id = getRouterParam(event, "id") ?? "";
  if (!parseTypeId(id, "body")) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  const parsed = normalizeAdminBodyEdit(await readBody(event));
  if (!parsed.ok) {
    throw createError({
      statusCode: 422,
      statusMessage: "Check the body details",
      data: { errors: parsed.errors },
    });
  }
  const db = useDb(event);
  const parentProblem = await bodyParentError(db, id, parsed.changes.parent_id);
  if (parentProblem) {
    throw createError({
      statusCode: 422,
      statusMessage: "Check the body details",
      data: { errors: { parentId: parentProblem } },
    });
  }
  const statements = await buildAdminBodyEdit(db, id, parsed.changes, {
    actor: actorOf(admin),
    now: new Date().toISOString(),
  });
  if (!statements) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  await runBatch(event, statements);
  return {
    id,
    changed: statements.length > 0,
    path: bodyPath({ id, name: parsed.changes.name }),
  };
});
