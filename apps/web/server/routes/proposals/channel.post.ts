import { can } from "@pma/auth";
import { parseChannelId } from "@pma/db";
import { z } from "zod";

const channelForm = z.strictObject({
  about: z.string(),
  channel: z.string().trim().min(1).max(300),
  titleIncludes: z.string().trim().max(200),
  reason: z.string().trim().max(2000),
});

/**
 * Adds a YouTube channel where a body posts recordings (admins) or suggests
 * it (contributors). A plain form post from `/recordings/suggest`.
 * @param event The current request: `about` (the body), channel, title text,
 * reason.
 * @returns A redirect to the body, or back to the form with errors.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "propose");
  const form = await readForm(event);
  const target = await describeProposalTarget(event, form.about ?? "");
  if (!target || !form.about?.startsWith("body_")) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  const parsed = channelForm.safeParse(form);
  const page = "/recordings/suggest";
  if (!parsed.success) {
    return backToForm(event, page, form, failedFields(parsed.error));
  }
  const { about, channel, titleIncludes, reason } = parsed.data;
  const channelId = parseChannelId(channel);
  if (!channelId) return backToForm(event, page, form, ["channel"]);
  if (!can(user, "edit") && !reason) {
    return backToForm(event, page, form, ["reason"]);
  }
  const outcome = await addChannel(event, user, {
    bodyId: about,
    channelId,
    titleIncludes,
    reason,
  });
  return sendRedirect(event, `${target.path}?changed=${outcome}`, 303);
});
