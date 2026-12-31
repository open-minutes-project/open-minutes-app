import { getReportableLink } from "@pma/db";

/**
 * A record and where its link leads, for the form that reports a wrong one.
 * @param event The current request; `artifactId` is the record's TypeID.
 * @returns The record, its current link and its meeting.
 */
export default defineEventHandler(async (event) => {
  await requireSuggest(event, "suggest:link");
  setResponseHeader(event, "cache-control", "private, no-store");
  const link = await getReportableLink(
    useDb(event),
    getRouterParam(event, "artifactId") ?? "",
  );
  const meeting = link && (await describeProposalTarget(event, link.meetingId));
  if (!link || !meeting) {
    throw createError({ statusCode: 404, statusMessage: "No such record" });
  }
  const { artifactId, type, title, stage, url } = link;
  return {
    artifactId,
    type,
    title,
    stage,
    url,
    meeting: { label: meeting.label, path: meeting.path },
  };
});
