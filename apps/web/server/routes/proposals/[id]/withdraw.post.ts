/**
 * Withdraws one's own pending proposal.
 * @param event The current request; `id` is the proposal.
 * @returns A redirect to the account page.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "report");
  const id = getRouterParam(event, "id") ?? "";
  await useDb(event)
    .updateTable("proposal")
    .set({ status: "withdrawn", reviewed_at: new Date().toISOString() })
    .where("id", "=", id)
    .where("proposed_by", "=", user.id)
    .where("status", "=", "pending")
    .execute();
  return sendRedirect(event, "/account#suggestions", 303);
});
