/**
 * Names a meeting or public body and gives its page, for the report and
 * suggest forms.
 * @param event The current request; `id` is a meeting or body TypeID.
 * @returns The record's ID, label and path.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const target = await describeProposalTarget(event, id);
  if (!target) {
    throw createError({ statusCode: 404, statusMessage: "No such page" });
  }
  return { id, label: target.label, path: target.path };
});
