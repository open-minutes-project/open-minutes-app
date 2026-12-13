import { can } from "@pma/auth";
import { z } from "zod";

const webUrl = z.url({ protocol: /^https?$/u }).max(2000);

const pressForm = z.strictObject({
  about: z.string(),
  url: webUrl,
  headline: z.string().trim().min(1).max(500),
  outlet: z.string().trim().min(1).max(200),
  author: z.string().trim().max(200),
  publishedOn: z.iso.date(),
  archiveUrl: z.union([z.literal(""), webUrl]),
});

/**
 * Suggests a news article about a meeting or body (contributors), or adds it
 * at once (admins). A plain form post from `/press/suggest`.
 * @param event The current request: the article's fields and `about`.
 * @returns A redirect back to the page, or to the form with errors.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "propose");
  const form = await readForm(event);
  const target = await describeProposalTarget(event, form.about ?? "");
  if (!target) {
    throw createError({ statusCode: 404, statusMessage: "No such page" });
  }
  const parsed = pressForm.safeParse(form);
  if (!parsed.success) {
    const fields = [
      ...new Set(parsed.error.issues.map((i) => String(i.path[0]))),
    ];
    const query = new URLSearchParams({ ...form, error: fields.join(",") });
    return sendRedirect(event, `/press/suggest?${query}`, 303);
  }
  const { about, author, archiveUrl, ...fields } = parsed.data;
  const input = {
    ...fields,
    author: author || null,
    archiveUrl: archiveUrl || null,
    targets: [about],
  };
  if (can(user, "edit")) {
    event.context.admin = user;
    await savePressItem(event, input);
    return sendRedirect(event, `${target.path}?changed=edited`, 303);
  }
  await proposePress(event, user, input);
  return sendRedirect(event, `${target.path}?changed=proposed`, 303);
});
