import { can } from "@pma/auth";
import { getReportableLink, LINK_PROBLEMS } from "@pma/db";
import { z } from "zod";

const linkForm = z.strictObject({
  record: z.string(),
  problem: z.enum(LINK_PROBLEMS),
  url: z.union([z.literal(""), correctAddress]),
  note: z.string().trim().max(2000),
});

/**
 * Reports a record's wrong link, or corrects it at once (admins). A plain
 * form post from `/links/suggest`.
 * @param event The current request: `record` (the artifact), what's wrong,
 *   the right address if known, and anything else.
 * @returns A redirect to the meeting, or back to the form with errors.
 */
export default defineEventHandler(async (event) => {
  const user = await requireSuggest(event, "suggest:link");
  const form = await readForm(event);
  const link = await getReportableLink(useDb(event), form.record ?? "");
  const target = link && (await describeProposalTarget(event, link.meetingId));
  if (!link || !target) {
    throw createError({ statusCode: 404, statusMessage: "No such record" });
  }
  const parsed = linkForm.safeParse(form);
  const errors = parsed.success ? [] : failedFields(parsed.error);
  if (form.url?.trim() === link.url) errors.push("same");
  // An admin has nobody to report to.
  if (can(user, "edit") && !form.url) errors.push("url");
  if (form.problem === "other" && !form.url && !form.note?.trim()) {
    errors.push("note");
  }
  if (!parsed.success || errors.length > 0) {
    return backToForm(event, "/links/suggest", form, errors);
  }
  const { problem, url, note } = parsed.data;
  const outcome = await reportLink(event, user, link, {
    problem,
    url: url || null,
    note,
  });
  if (outcome === "limit") {
    return backToForm(event, "/links/suggest", form, ["limit"]);
  }
  return sendRedirect(event, `${target.path}?changed=${outcome}`, 303);
});
