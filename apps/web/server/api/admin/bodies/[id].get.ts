import { bodyEditValues, listBodyParentOptions, parseTypeId } from "@pma/db";

/**
 * The editable values of one body and the parents it may choose.
 * @param event The current request; `id` is a body TypeID.
 * @returns The body's editable fields, allowed parents and canonical path.
 */
export default defineEventHandler(async (event) => {
  if (!event.context.admin) await requireAdmin(event);
  const id = getRouterParam(event, "id") ?? "";
  if (!parseTypeId(id, "body")) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  const db = useDb(event);
  const [values, parents] = await Promise.all([
    bodyEditValues(db, id),
    listBodyParentOptions(db, id),
  ]);
  if (!values) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  return {
    id,
    name: values.name,
    classification: values.classification,
    description: values.description,
    url: values.url,
    foundingDate: values.founding_date,
    dissolutionDate: values.dissolution_date,
    parentId: values.parent_id,
    parents,
    path: bodyPath({ id, name: values.name }),
  };
});
