/**
 * Turns decision emails on or off for a contributor.
 * @param event The current request: form field `notify` ("1" or "0").
 * @returns A redirect to the account page.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "propose");
  const notify = (await readForm(event)).notify === "1" ? 1 : 0;
  await useDb(event)
    .updateTable("auth_user")
    .set({ notify_decisions: notify })
    .where("id", "=", user.id)
    .execute();
  return sendRedirect(event, "/account?saved=1#suggestions", 303);
});
