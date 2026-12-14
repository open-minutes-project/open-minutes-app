import { jurisdictionEditValues, parseTypeId } from "@pma/db";

/**
 * The editable values of one jurisdiction for its admin form.
 * @param event The current request; `id` is a jurisdiction TypeID.
 * @returns The place's editable fields and canonical path.
 */
export default defineEventHandler(async (event) => {
  if (!event.context.admin) await requireAdmin(event);
  const id = getRouterParam(event, "id") ?? "";
  const values = parseTypeId(id, "jurisdiction")
    ? await jurisdictionEditValues(useDb(event), id)
    : undefined;
  if (!values) {
    throw createError({
      statusCode: 404,
      statusMessage: "No such jurisdiction",
    });
  }
  return {
    id,
    name: values.name,
    classification: values.classification,
    description: values.description,
    url: values.url,
    timeZone: values.time_zone,
    foundingDate: values.founding_date,
    dissolutionDate: values.dissolution_date,
    path: jurisdictionPath({ id, name: values.name }),
  };
});
