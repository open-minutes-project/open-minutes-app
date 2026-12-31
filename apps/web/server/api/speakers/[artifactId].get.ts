import { getSpeakerSheet } from "@pma/db";

/**
 * A transcript's numbered speakers, with their longest remarks and who they
 * may be, for the page that names them.
 * @param event The current request; `artifactId` is a transcript's TypeID.
 * @returns The meeting, the people to choose from and the speakers.
 */
export default defineEventHandler(async (event) => {
  await requireSuggest(event, "suggest:speakers");
  setResponseHeader(event, "cache-control", "private, no-store");
  const sheet = await getSpeakerSheet(
    useDb(event),
    getRouterParam(event, "artifactId") ?? "",
  );
  const meeting =
    sheet && (await describeProposalTarget(event, sheet.meetingId));
  if (!sheet || !meeting) {
    throw createError({
      statusCode: 404,
      statusMessage: "No such transcript with speaker labels",
    });
  }
  return {
    artifactId: sheet.artifactId,
    versionId: sheet.versionId,
    meeting: { label: meeting.label, path: meeting.path },
    people: sheet.people,
    speakers: sheet.speakers.map((s) =>
      Object.assign(s, {
        quotes: s.quotes.map((q) =>
          Object.assign(q, { href: recordingHref(sheet.youtubeId, q.start) }),
        ),
      }),
    ),
  };
});
