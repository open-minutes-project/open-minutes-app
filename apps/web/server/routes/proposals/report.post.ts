/**
 * Saves a reader's report of a problem on a meeting or body page.
 * @param event The current request: form fields `about` and `note`.
 * @returns A redirect back to the page, or to the form with an error.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "report");
  const form = await readForm(event);
  const about = form.about ?? "";
  const note = (form.note ?? "").trim();
  const target = await describeProposalTarget(event, about);
  if (!target) {
    throw createError({ statusCode: 404, statusMessage: "No such page" });
  }
  if (!note || note.length > 2000) {
    return sendRedirect(
      event,
      `/report?about=${encodeURIComponent(about)}&error=note`,
      303,
    );
  }
  await reportProblem(event, user, about, note);
  return sendRedirect(event, `${target.path}?changed=reported`, 303);
});
