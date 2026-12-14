import { can } from "@pma/auth";
import { LINKABLE_RECORD_TYPES } from "@pma/db";
import { z } from "zod";

const recordForm = z.strictObject({
  about: z.string(),
  type: z.enum(LINKABLE_RECORD_TYPES),
  url: z.url({ protocol: /^https?$/u }).max(2000),
  reason: z.string().trim().max(2000),
});

/**
 * Adds a missing record's link to a meeting (admins) or suggests it
 * (contributors). A plain form post from `/records/suggest`.
 * @param event The current request: `about` (the meeting), type, url, reason.
 * @returns A redirect to the meeting, or back to the form with errors.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "propose");
  const form = await readForm(event);
  const target = await describeProposalTarget(event, form.about ?? "");
  if (!target || !form.about?.startsWith("meeting_")) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  const parsed = recordForm.safeParse(form);
  if (!parsed.success) {
    return backToForm(
      event,
      "/records/suggest",
      form,
      failedFields(parsed.error),
    );
  }
  const { about, type, url, reason } = parsed.data;
  if (!can(user, "edit") && !reason) {
    return backToForm(event, "/records/suggest", form, ["reason"]);
  }
  const outcome = await addRecord(event, user, {
    meetingId: about,
    type,
    url,
    reason,
  });
  return sendRedirect(event, `${target.path}?changed=${outcome}`, 303);
});
