import { z } from "zod";

const placeForm = z.strictObject({
  about: z.string(),
  name: z.string().trim().min(1).max(300),
  website: z.url({ protocol: /^https?$/u }).max(2000),
  reason: z.string().trim().min(1).max(2000),
});

/**
 * Suggests a public body or place to add. Every suggestion waits in review,
 * since setting one up is an admin's job. A plain form post from
 * `/places/suggest`.
 * @param event The current request: `about` (the place it's in, or empty),
 * name, website, reason.
 * @returns A redirect to the account page, or back to the form with errors.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "propose");
  const form = await readForm(event);
  const about = form.about ?? "";
  if (
    about &&
    (!about.startsWith("jurisdiction_") ||
      !(await describeProposalTarget(event, about)))
  ) {
    throw createError({ statusCode: 404, statusMessage: "No such place" });
  }
  const parsed = placeForm.safeParse(form);
  if (!parsed.success) {
    return backToForm(
      event,
      "/places/suggest",
      form,
      failedFields(parsed.error),
    );
  }
  const { name, website, reason } = parsed.data;
  await proposePlace(event, user, { placeId: about, name, website, reason });
  return sendRedirect(event, "/account?sent=place", 303);
});
