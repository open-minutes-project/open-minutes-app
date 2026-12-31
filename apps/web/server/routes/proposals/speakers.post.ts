import { can } from "@pma/auth";
import { getSpeakerSheet } from "@pma/db";

/**
 * Names a transcript's speakers (admins) or suggests names (anyone else
 * signed in). A
 * plain form post from `/speakers/suggest`.
 * @param event The current request: the transcript, its version, and for each
 *   speaker `who-N`, with `name-N` and `role-N` for someone not listed.
 * @returns A redirect to the meeting, or back to the form with errors.
 */
export default defineEventHandler(async (event) => {
  const user = await requireSuggest(event, "suggest:speakers");
  const form = await readForm(event);
  const sheet = await getSpeakerSheet(useDb(event), form.transcript ?? "");
  const target =
    sheet && (await describeProposalTarget(event, sheet.meetingId));
  if (!sheet || !target) {
    throw createError({ statusCode: 404, statusMessage: "No such transcript" });
  }
  if (sheet.versionId !== form.version) throw transcriptRedone();
  const { choices, errors } = parseSpeakerForm(form, sheet);
  const reason = (form.reason ?? "").trim().slice(0, 2000);
  if (!can(user, "edit") && !reason) errors.push("reason");
  const back = (problems: string[]) => {
    // Untouched speakers are left out, since a long meeting has many.
    const typed = Object.fromEntries(
      Object.entries(form).filter(([key, v]) => v !== "" && key !== "version"),
    );
    return backToForm(event, "/speakers/suggest", typed, problems);
  };
  if (errors.length > 0) return back(errors);
  const outcome = await nameSpeakers(event, user, sheet, choices, reason);
  if (outcome === "many" || outcome === "limit") return back([outcome]);
  return sendRedirect(
    event,
    `${target.path}?transcript=${sheet.artifactId}&changed=${outcome}`,
    303,
  );
});
